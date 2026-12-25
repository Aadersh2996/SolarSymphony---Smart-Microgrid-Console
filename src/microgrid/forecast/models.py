"""Multi-horizon forecasting model ladder with split-conformal calibration & RTX 5060 PyTorch GRU.

Model ladder (trained chronologically, selected on VALIDATION only, evaluated on LOCKED TEST):
    1. Persistence baseline (last observed value projected across t+1..t+15)
    2. Ridge regression (multi-horizon linear reference, scaler fit on train only)
    3. HistGradientBoostingRegressor (compact tree baseline, point + optional quantile 5%/95%)
    4. Compact PyTorch GRU (CUDA GPU if available via --device auto, live epoch logs, checkpointing,
       early stopping, resume support, graceful CPU fallback on OOM)

Uncertainty estimation:
    - Split-conformal symmetric residual calibration per horizon on `calibration` split (nominal 90%)
    - Quantile regression (5th/95th percentiles) comparison for HistGradientBoosting
    - Physical PV clipping (lower >= 0, optional upper <= train_max * 1.05)
    - Calibration ordered net-demand error-block library saved for adaptive_reserve controller
"""

from __future__ import annotations

import json
import math
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.preprocessing import StandardScaler

from microgrid.config import get_git_revision, load_yaml, sha256_file
from microgrid.forecast.features import build_feature_matrix, build_supervised_dataset
from microgrid.metrics import forecast_metrics


class CompactGRU(nn.Module):
    """Lightweight multi-horizon GRU mapping past sequence [B, L, F] -> future [B, H]."""

    def __init__(
        self,
        input_dim: int,
        hidden_size: int = 64,
        num_layers: int = 2,
        horizon_steps: int = 15,
        dropout: float = 0.15,
    ) -> None:
        super().__init__()
        self.gru = nn.GRU(
            input_size=input_dim,
            hidden_size=hidden_size,
            num_layers=num_layers,
            batch_first=True,
            dropout=dropout if num_layers > 1 else 0.0,
        )
        self.head = nn.Sequential(
            nn.LayerNorm(hidden_size),
            nn.Linear(hidden_size, hidden_size // 2),
            nn.GELU(),
            nn.Linear(hidden_size // 2, horizon_steps),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        out, _ = self.gru(x)
        last = out[:, -1, :]
        return self.head(last)


class GRUForecaster:
    """Wrapper managing device selection, scaling, checkpointing, early stopping, and resume."""

    def __init__(
        self,
        *,
        seq_len: int = 60,
        hidden_size: int = 64,
        num_layers: int = 2,
        dropout: float = 0.15,
        horizon_steps: int = 15,
        batch_size: int = 512,
        epochs: int = 12,
        learning_rate: float = 1.5e-3,
        weight_decay: float = 1e-4,
        early_stopping_patience: int = 4,
        device_pref: str = "auto",
        seed: int = 42,
    ) -> None:
        self.seq_len = seq_len
        self.hidden_size = hidden_size
        self.num_layers = num_layers
        self.dropout = dropout
        self.horizon_steps = horizon_steps
        self.batch_size = batch_size
        self.epochs = epochs
        self.learning_rate = learning_rate
        self.weight_decay = weight_decay
        self.patience = early_stopping_patience
        self.seed = seed
        if device_pref == "auto":
            self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        else:
            self.device = torch.device(device_pref)

        self.scaler_x = StandardScaler()
        self.y_mean: float = 0.0
        self.y_std: float = 1.0
        self.model: CompactGRU | None = None
        self.history: list[dict[str, Any]] = []
        self.best_val_rmse: float = float("inf")
        self.best_epoch: int = 0
        self.gpu_peak_mem_mb: float = 0.0

    def _build_model(self, input_dim: int) -> CompactGRU:
        torch.manual_seed(self.seed)
        if self.device.type == "cuda":
            torch.cuda.manual_seed_all(self.seed)
        return CompactGRU(
            input_dim=input_dim,
            hidden_size=self.hidden_size,
            num_layers=self.num_layers,
            horizon_steps=self.horizon_steps,
            dropout=self.dropout,
        ).to(self.device)

    @staticmethod
    def _gather_sequences(x_scaled: np.ndarray, indices: np.ndarray, seq_len: int) -> np.ndarray:
        """Build [N, seq_len, F] tensor from issue indices t using [t-seq_len+1 .. t] ONLY."""
        n = len(indices)
        f = x_scaled.shape[1]
        out = np.empty((n, seq_len, f), dtype=np.float32)
        for i, t in enumerate(indices):
            out[i] = x_scaled[t - seq_len + 1 : t + 1]
        return out

    def fit(
        self,
        raw_seq_features: np.ndarray,
        train_idx: np.ndarray,
        train_y: np.ndarray,
        val_idx: np.ndarray,
        val_y: np.ndarray,
        *,
        checkpoint_path: Path,
        log_path: Path | None = None,
        resume: bool = False,
        target_name: str = "pv_w",
    ) -> dict[str, Any]:
        self.scaler_x.fit(raw_seq_features[train_idx])
        x_scaled = np.nan_to_num(
            self.scaler_x.transform(np.nan_to_num(raw_seq_features, nan=0.0)), nan=0.0
        ).astype(np.float32)
        x_scaled = np.clip(x_scaled, -8.0, 8.0)

        self.y_mean = float(np.mean(train_y))
        self.y_std = float(max(np.std(train_y), 1.0))

        train_y_s = ((train_y - self.y_mean) / self.y_std).astype(np.float32)
        val_y_s = ((val_y - self.y_mean) / self.y_std).astype(np.float32)

        input_dim = x_scaled.shape[1]
        self.model = self._build_model(input_dim)
        optimizer = torch.optim.AdamW(
            self.model.parameters(), lr=self.learning_rate, weight_decay=self.weight_decay
        )
        scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(
            optimizer, mode="min", factor=0.5, patience=2
        )
        criterion = nn.MSELoss()

        start_epoch = 1
        best_state: dict[str, torch.Tensor] | None = None
        if resume and checkpoint_path.exists():
            ckpt = torch.load(checkpoint_path, map_location=self.device, weights_only=False)
            self.model.load_state_dict(ckpt["model_state_dict"])
            optimizer.load_state_dict(ckpt["optimizer_state_dict"])
            start_epoch = int(ckpt["epoch"]) + 1
            self.best_val_rmse = float(ckpt.get("best_val_rmse", float("inf")))
            self.best_epoch = int(ckpt.get("best_epoch", 0))
            self.history = list(ckpt.get("history", []))
            print(f"[GRU:{target_name}] Resumed from epoch {start_epoch - 1}", flush=True)

        x_val_seq = self._gather_sequences(x_scaled, val_idx, self.seq_len)
        rng = np.random.default_rng(self.seed)

        def _run_epochs(bs: int) -> None:
            nonlocal best_state
            no_improve = 0
            t_start = time.perf_counter()
            if self.device.type == "cuda":
                torch.cuda.reset_peak_memory_stats(self.device)
            for ep in range(start_epoch, self.epochs + 1):
                ep_t0 = time.perf_counter()
                self.model.train()  # type: ignore[union-attr]
                order = rng.permutation(len(train_idx))
                losses: list[float] = []
                for start in range(0, len(order), bs):
                    sel = order[start : start + bs]
                    xb_np = self._gather_sequences(x_scaled, train_idx[sel], self.seq_len)
                    yb_np = train_y_s[sel]
                    xb = torch.from_numpy(xb_np).to(self.device, non_blocking=False)
                    yb = torch.from_numpy(yb_np).to(self.device, non_blocking=False)
                    optimizer.zero_grad(set_to_none=True)
                    pred = self.model(xb)  # type: ignore[misc]
                    loss = criterion(pred, yb)
                    loss.backward()
                    torch.nn.utils.clip_grad_norm_(self.model.parameters(), 1.0)  # type: ignore[union-attr]
                    optimizer.step()
                    losses.append(float(loss.item()))

                tr_rmse = math.sqrt(max(0.0, float(np.mean(losses)))) * self.y_std

                self.model.eval()  # type: ignore[union-attr]
                val_preds: list[np.ndarray] = []
                with torch.no_grad():
                    for start in range(0, len(x_val_seq), bs * 2):
                        xb = torch.from_numpy(x_val_seq[start : start + bs * 2]).to(self.device)
                        vp = self.model(xb).cpu().numpy()  # type: ignore[misc]
                        val_preds.append(vp)
                val_pred_s = np.concatenate(val_preds, axis=0)
                val_rmse = float(np.sqrt(np.mean((val_pred_s - val_y_s) ** 2)) * self.y_std)
                val_mae = float(np.mean(np.abs(val_pred_s - val_y_s)) * self.y_std)
                scheduler.step(val_rmse)
                lr_now = float(optimizer.param_groups[0]["lr"])
                ep_sec = time.perf_counter() - ep_t0
                mem_mb = (
                    float(torch.cuda.max_memory_allocated(self.device) / (1024 * 1024))
                    if self.device.type == "cuda"
                    else 0.0
                )
                self.gpu_peak_mem_mb = max(self.gpu_peak_mem_mb, mem_mb)

                row = {
                    "target": target_name,
                    "epoch": ep,
                    "train_rmse_w": round(tr_rmse, 4),
                    "val_rmse_w": round(val_rmse, 4),
                    "val_mae_w": round(val_mae, 4),
                    "lr": round(lr_now, 7),
                    "epoch_s": round(ep_sec, 2),
                    "elapsed_s": round(time.perf_counter() - t_start, 2),
                    "gpu_peak_mb": round(mem_mb, 1),
                    "device": str(self.device),
                }
                self.history.append(row)
                msg = (
                    f"[GRU:{target_name}] ep {ep:02d}/{self.epochs} "
                    f"train_rmse={tr_rmse:.2f}W val_rmse={val_rmse:.2f}W val_mae={val_mae:.2f}W "
                    f"lr={lr_now:.5f} {ep_sec:.2f}s dev={self.device}"
                    + (f" vram_peak={mem_mb:.1f}MB" if mem_mb > 0 else "")
                )
                print(msg, flush=True)
                if log_path is not None:
                    log_path.parent.mkdir(parents=True, exist_ok=True)
                    with log_path.open("a", encoding="utf-8") as fh:
                        fh.write(json.dumps(row) + "\n")

                if val_rmse < self.best_val_rmse - 1e-4:
                    self.best_val_rmse = val_rmse
                    self.best_epoch = ep
                    no_improve = 0
                    best_state = {
                        k: v.detach().cpu().clone() for k, v in self.model.state_dict().items()
                    }  # type: ignore[union-attr]
                    checkpoint_path.parent.mkdir(parents=True, exist_ok=True)
                    torch.save(
                        {
                            "epoch": ep,
                            "best_epoch": self.best_epoch,
                            "best_val_rmse": self.best_val_rmse,
                            "model_state_dict": best_state,
                            "optimizer_state_dict": optimizer.state_dict(),
                            "scaler_mean": self.scaler_x.mean_,
                            "scaler_scale": self.scaler_x.scale_,
                            "y_mean": self.y_mean,
                            "y_std": self.y_std,
                            "seq_len": self.seq_len,
                            "input_dim": input_dim,
                            "hidden_size": self.hidden_size,
                            "num_layers": self.num_layers,
                            "dropout": self.dropout,
                            "horizon_steps": self.horizon_steps,
                            "history": self.history,
                            "device_trained": str(self.device),
                        },
                        checkpoint_path,
                    )
                else:
                    no_improve += 1
                    if no_improve >= self.patience:
                        print(
                            f"[GRU:{target_name}] Early stopping at epoch {ep} (best={self.best_epoch})",
                            flush=True,
                        )
                        break

        try:
            _run_epochs(self.batch_size)
        except RuntimeError as exc:
            if "out of memory" in str(exc).lower() and self.device.type == "cuda":
                print(
                    f"[GRU:{target_name}] CUDA OOM caught; retrying with reduced batch_size={max(64, self.batch_size // 4)}",
                    flush=True,
                )
                torch.cuda.empty_cache()
                try:
                    _run_epochs(max(64, self.batch_size // 4))
                except RuntimeError:
                    print(f"[GRU:{target_name}] Falling back to CPU.", flush=True)
                    self.device = torch.device("cpu")
                    self.model = self.model.to(self.device)  # type: ignore[union-attr]
                    _run_epochs(max(64, self.batch_size // 2))
            else:
                raise

        if best_state is not None:
            self.model.load_state_dict(best_state)  # type: ignore[union-attr]
        elif checkpoint_path.exists():
            ckpt = torch.load(checkpoint_path, map_location=self.device, weights_only=False)
            self.model.load_state_dict(ckpt["model_state_dict"])  # type: ignore[union-attr]

        return {
            "device_used": str(self.device),
            "best_epoch": self.best_epoch,
            "best_val_rmse_w": round(self.best_val_rmse, 4),
            "epochs_ran": len(self.history),
            "gpu_peak_mem_mb": round(self.gpu_peak_mem_mb, 2),
            "history": self.history,
        }

    def predict(
        self, raw_seq_features: np.ndarray, indices: np.ndarray, batch_size: int = 1024
    ) -> np.ndarray:
        assert self.model is not None, "GRU model not initialized."
        x_scaled = np.nan_to_num(
            self.scaler_x.transform(np.nan_to_num(raw_seq_features, nan=0.0)), nan=0.0
        ).astype(np.float32)
        x_scaled = np.clip(x_scaled, -8.0, 8.0)
        self.model.eval()
        preds: list[np.ndarray] = []
        with torch.no_grad():
            for start in range(0, len(indices), batch_size):
                sub_idx = indices[start : start + batch_size]
                xb_np = self._gather_sequences(x_scaled, sub_idx, self.seq_len)
                xb = torch.from_numpy(xb_np).to(self.device)
                vp = self.model(xb).cpu().numpy()
                preds.append(vp * self.y_std + self.y_mean)
        return np.concatenate(preds, axis=0)

    @classmethod
    def load(cls, checkpoint_path: Path, device_pref: str = "auto") -> GRUForecaster:
        dev = (
            torch.device("cuda" if torch.cuda.is_available() else "cpu")
            if device_pref == "auto"
            else torch.device(device_pref)
        )
        ckpt = torch.load(checkpoint_path, map_location=dev, weights_only=False)
        obj = cls(
            seq_len=int(ckpt["seq_len"]),
            hidden_size=int(ckpt["hidden_size"]),
            num_layers=int(ckpt["num_layers"]),
            dropout=float(ckpt["dropout"]),
            horizon_steps=int(ckpt["horizon_steps"]),
            device_pref=str(dev),
        )
        obj.scaler_x.mean_ = ckpt["scaler_mean"]
        obj.scaler_x.scale_ = ckpt["scaler_scale"]
        obj.scaler_x.var_ = ckpt["scaler_scale"] ** 2
        obj.scaler_x.n_features_in_ = int(ckpt["input_dim"])
        obj.y_mean = float(ckpt["y_mean"])
        obj.y_std = float(ckpt["y_std"])
        obj.model = obj._build_model(int(ckpt["input_dim"]))
        obj.model.load_state_dict(ckpt["model_state_dict"])
        obj.model.eval()
        obj.best_epoch = int(ckpt.get("best_epoch", 0))
        obj.best_val_rmse = float(ckpt.get("best_val_rmse", float("inf")))
        obj.history = list(ckpt.get("history", []))
        return obj


def _build_gru_raw_features(df: pd.DataFrame) -> tuple[np.ndarray, list[str]]:
    """Compact sequential feature channels per minute (strictly causal row-level values)."""
    pv = pd.to_numeric(df["pv_w"], errors="coerce").to_numpy(dtype=np.float32)
    ld = pd.to_numeric(df["load_w"], errors="coerce").to_numpy(dtype=np.float32)
    ts = pd.to_datetime(df["timestamp_utc"], utc=True)
    tod = ((ts.dt.hour * 60.0 + ts.dt.minute) / 1440.0).to_numpy(dtype=np.float32)
    dow = (ts.dt.dayofweek / 7.0).to_numpy(dtype=np.float32)
    cols = [
        pv,
        ld,
        np.sin(2 * np.pi * tod),
        np.cos(2 * np.pi * tod),
        np.sin(2 * np.pi * dow),
        np.cos(2 * np.pi * dow),
    ]
    names = ["pv_w", "load_w", "tod_sin", "tod_cos", "dow_sin", "dow_cos"]
    for wc in ("irradiance_wm2", "ambient_temp_c", "wind_speed_ms"):
        if wc in df.columns:
            cols.append(pd.to_numeric(df[wc], errors="coerce").to_numpy(dtype=np.float32))
            names.append(wc)
    return np.column_stack(cols).astype(np.float32), names


def _calibrate_symmetric_conformal(
    y_cal_true: np.ndarray,
    y_cal_pred: np.ndarray,
    nominal_coverage: float = 0.90,
) -> np.ndarray:
    """Split-conformal quantile of |y - y_hat| per horizon with finite-sample correction."""
    abs_err = np.abs(y_cal_true - y_cal_pred)
    n = abs_err.shape[0]
    q_level = min(1.0, math.ceil((n + 1) * nominal_coverage) / max(1, n))
    return np.quantile(abs_err, q_level, axis=0).astype(np.float64)


def _apply_interval_bounds(
    pred: np.ndarray,
    q_half: np.ndarray,
    *,
    target: str,
    pv_upper_cap: float | None = None,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    pt = pred.astype(np.float64).copy()
    lo = pt - q_half[None, :]
    hi = pt + q_half[None, :]
    if target == "pv_w":
        pt = np.clip(pt, 0.0, pv_upper_cap if pv_upper_cap is not None else None)
        lo = np.clip(lo, 0.0, None)
        hi = np.clip(hi, pt, pv_upper_cap if pv_upper_cap is not None else None)
        lo = np.minimum(lo, pt)
    elif target == "load_w":
        pt = np.clip(pt, 0.0, None)
        lo = np.clip(lo, 0.0, None)
        lo = np.minimum(lo, pt)
        hi = np.maximum(hi, pt)
    else:
        lo = np.minimum(lo, pt)
        hi = np.maximum(hi, pt)
    return pt, lo, hi


def _score_predictions_by_horizon(
    y_true: np.ndarray,
    pt: np.ndarray,
    lo: np.ndarray,
    hi: np.ndarray,
    *,
    nominal_coverage: float,
    reported_horizons: list[int],
    q_lo: np.ndarray | None = None,
    q_hi: np.ndarray | None = None,
) -> dict[str, Any]:
    out: dict[str, Any] = {"by_horizon": {}, "overall_1_to_15": {}}
    alpha = 1.0 - nominal_coverage
    for h in reported_horizons:
        k = h - 1
        if k < y_true.shape[1]:
            q_dict = None
            if q_lo is not None and q_hi is not None:
                q_dict = {alpha / 2.0: q_lo[:, k], 0.50: pt[:, k], 1.0 - alpha / 2.0: q_hi[:, k]}
            out["by_horizon"][f"h{h:02d}"] = forecast_metrics(
                y_true[:, k],
                pt[:, k],
                lo[:, k],
                hi[:, k],
                nominal_coverage=nominal_coverage,
                quantiles=q_dict,
            )
    all_q = None
    if q_lo is not None and q_hi is not None:
        all_q = {alpha / 2.0: q_lo.ravel(), 0.50: pt.ravel(), 1.0 - alpha / 2.0: q_hi.ravel()}
    out["overall_1_to_15"] = forecast_metrics(
        y_true.ravel(),
        pt.ravel(),
        lo.ravel(),
        hi.ravel(),
        nominal_coverage=nominal_coverage,
        quantiles=all_q,
    )
    return out


def _chronological_subsample(indices: np.ndarray, max_rows: int) -> np.ndarray:
    if len(indices) <= max_rows:
        return indices
    step = max(1, len(indices) // max_rows)
    sub = indices[::step][:max_rows]
    return sub


def _extract_error_blocks(
    pv_true: np.ndarray,
    pv_pred: np.ndarray,
    load_true: np.ndarray,
    load_pred: np.ndarray,
    *,
    pv_timestamps: np.ndarray | pd.Series | None = None,
    load_timestamps: np.ndarray | pd.Series | None = None,
    max_blocks: int = 600,
) -> np.ndarray:
    """Build calibration library of ordered net-demand error blocks aligned by issue timestamp."""
    if pv_timestamps is not None and load_timestamps is not None:
        pv_ts = pd.to_datetime(pd.Index(pv_timestamps), utc=True)
        ld_ts = pd.to_datetime(pd.Index(load_timestamps), utc=True)
        pv_pos = {ts: i for i, ts in enumerate(pv_ts)}
        common_pairs = [(pv_pos[ts], j) for j, ts in enumerate(ld_ts) if ts in pv_pos]
        common_pairs.sort(key=lambda pair: ld_ts[pair[1]])
        if not common_pairs:
            return np.zeros((0, pv_true.shape[1]), dtype=np.float32)
        pv_idx = np.array([p[0] for p in common_pairs], dtype=np.int64)
        ld_idx = np.array([p[1] for p in common_pairs], dtype=np.int64)
        net_err = (load_true[ld_idx] - pv_true[pv_idx]) - (load_pred[ld_idx] - pv_pred[pv_idx])
    else:
        n_min = min(len(pv_true), len(load_true))
        if len(pv_true) != len(load_true):
            raise ValueError(
                "pv and load arrays differ in length without timestamps; "
                "pass pv_timestamps and load_timestamps to align safely."
            )
        net_err = (load_true[:n_min] - pv_true[:n_min]) - (load_pred[:n_min] - pv_pred[:n_min])
    ok = np.all(np.isfinite(net_err), axis=1)
    clean = net_err[ok]
    if len(clean) == 0:
        return np.zeros((0, pv_true.shape[1]), dtype=np.float32)
    stride = max(1, len(clean) // max_blocks)
    return clean[::stride][:max_blocks].astype(np.float32)


def train_forecast_suite(
    forecast_config_path: str | Path = "configs/forecast.yaml",
    *,
    device_override: str | None = None,
    resume_override: bool | None = None,
    data_path_override: str | Path | None = None,
) -> dict[str, Any]:
    """Train & validate full forecasting ladder chronologically, evaluate ONCE on locked test."""
    cfg = load_yaml(forecast_config_path)
    seed = int(cfg.get("seed", 42))
    h_steps = int(cfg.get("horizon_steps", 15))
    reported_h = [int(x) for x in cfg.get("reported_horizons", [1, 5, 15])]
    nom_cov = float(cfg.get("nominal_coverage", 0.90))
    alpha = 1.0 - nom_cov

    data_path = Path(data_path_override or cfg["data_path"])
    if not data_path.exists():
        raise FileNotFoundError(f"Prepared dataset not found: {data_path}")
    df = pd.read_parquet(data_path) if data_path.suffix == ".parquet" else pd.read_csv(data_path)
    df["timestamp_utc"] = pd.to_datetime(df["timestamp_utc"], utc=True)

    out_dir = Path(cfg.get("output_dir", "models"))
    log_dir = Path(cfg.get("log_dir", "experiments/logs"))
    out_dir.mkdir(parents=True, exist_ok=True)
    log_dir.mkdir(parents=True, exist_ok=True)

    f_cfg = cfg.get("features", {})
    m_cfg = cfg.get("models", {})
    u_cfg = cfg.get("uncertainty", {})
    dev_pref = device_override or str(m_cfg.get("gru", {}).get("device", "auto"))
    resume_flag = (
        bool(m_cfg.get("gru", {}).get("resume", False))
        if resume_override is None
        else resume_override
    )

    targets = list(cfg.get("targets", ["pv_w", "load_w"]))
    if cfg.get("include_direct_net_demand_experiment", False) and "net_demand_w" not in targets:
        targets.append("net_demand_w")

    gru_raw_x, gru_raw_names = _build_gru_raw_features(df)
    gru_seq_len = int(m_cfg.get("gru", {}).get("seq_len", 60))

    results: dict[str, Any] = {
        "created_utc": datetime.now(timezone.utc).isoformat(),
        "git_revision": get_git_revision(),
        "data_path": str(data_path).replace("\\", "/"),
        "data_sha256": sha256_file(data_path),
        "horizon_steps": h_steps,
        "reported_horizons": reported_h,
        "nominal_coverage": nom_cov,
        "seed": seed,
        "device_pref": dev_pref,
        "cuda_available": bool(torch.cuda.is_available()),
        "gpu_name": torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
        "targets": {},
        "selected_models": {},
        "net_demand_comparison": {},
    }

    cal_cache: dict[str, dict[str, tuple[np.ndarray, np.ndarray, np.ndarray]]] = {}
    test_cache: dict[str, dict[str, dict[str, np.ndarray]]] = {}

    for target in targets:
        print(f"\n=== Target: {target} ===", flush=True)
        feat_df, y_mat, valid_mask, splits, ts_series, feat_cols = build_supervised_dataset(
            df,
            target,
            horizon_steps=h_steps,
            lags_minutes=f_cfg.get("lags_minutes"),
            rolling_windows_minutes=f_cfg.get("rolling_windows_minutes"),
            include_cyclical_time=bool(f_cfg.get("include_cyclical_time", True)),
            include_weather_lags=bool(f_cfg.get("include_weather_lags", True)),
            weather_lags_minutes=f_cfg.get("weather_lags_minutes"),
            require_observed_targets=True,
        )
        x_np = feat_df.to_numpy(dtype=np.float32)

        tr_idx = np.where(valid_mask & (splits.to_numpy() == "train"))[0]
        cal_idx = np.where(valid_mask & (splits.to_numpy() == "calibration"))[0]
        val_idx = np.where(valid_mask & (splits.to_numpy() == "validation"))[0]
        te_idx = np.where(valid_mask & (splits.to_numpy() == "locked_test"))[0]
        print(
            f"[{target}] Valid rows -> train={len(tr_idx):,}, cal={len(cal_idx):,}, "
            f"val={len(val_idx):,}, locked_test={len(te_idx):,}",
            flush=True,
        )
        if len(tr_idx) < 50 or len(cal_idx) < 20 or len(val_idx) < 20 or len(te_idx) < 20:
            raise RuntimeError(f"Insufficient valid rows for target {target}.")

        pv_upper_cap = None
        if target == "pv_w" and u_cfg.get("clip_pv_upper_from_train_max", True):
            pv_upper_cap = float(np.max(y_mat[tr_idx]) * 1.05)

        cal_cache[target] = {}
        test_cache[target] = {}
        target_res: dict[str, Any] = {
            "feature_columns": feat_cols,
            "row_counts": {
                "train": int(len(tr_idx)),
                "calibration": int(len(cal_idx)),
                "validation": int(len(val_idx)),
                "locked_test": int(len(te_idx)),
            },
            "pv_upper_cap_w": pv_upper_cap,
            "models": {},
        }

        if m_cfg.get("persistence", {}).get("enabled", True):
            now_col = (
                "pv_w_now"
                if target == "pv_w"
                else "load_w_now"
                if target == "load_w"
                else "net_demand_now"
            )
            now_vals = feat_df[now_col].to_numpy(dtype=np.float64)
            p_cal = np.repeat(now_vals[cal_idx, None], h_steps, axis=1)
            p_val = np.repeat(now_vals[val_idx, None], h_steps, axis=1)
            p_te = np.repeat(now_vals[te_idx, None], h_steps, axis=1)
            q_half = _calibrate_symmetric_conformal(y_mat[cal_idx], p_cal, nom_cov)
            v_pt, v_lo, v_hi = _apply_interval_bounds(
                p_val, q_half, target=target, pv_upper_cap=pv_upper_cap
            )
            t_pt, t_lo, t_hi = _apply_interval_bounds(
                p_te, q_half, target=target, pv_upper_cap=pv_upper_cap
            )
            val_m = _score_predictions_by_horizon(
                y_mat[val_idx],
                v_pt,
                v_lo,
                v_hi,
                nominal_coverage=nom_cov,
                reported_horizons=reported_h,
            )
            te_m = _score_predictions_by_horizon(
                y_mat[te_idx],
                t_pt,
                t_lo,
                t_hi,
                nominal_coverage=nom_cov,
                reported_horizons=reported_h,
            )
            target_res["models"]["persistence"] = {
                "validation": val_m,
                "locked_test": te_m,
                "conformal_half_width_w": [round(float(x), 4) for x in q_half],
                "train_time_s": 0.0,
            }
            cal_cache[target]["persistence"] = (
                y_mat[cal_idx],
                p_cal,
                ts_series.iloc[cal_idx].to_numpy(),
            )
            test_cache[target]["persistence"] = {
                "true": y_mat[te_idx],
                "pt": t_pt,
                "lo": t_lo,
                "hi": t_hi,
            }
            print(
                f"[persistence:{target}] val_rmse={val_m['overall_1_to_15']['rmse_w']:.2f}W "
                f"test_rmse={te_m['overall_1_to_15']['rmse_w']:.2f}W "
                f"test_picp={te_m['overall_1_to_15']['picp']:.3f}",
                flush=True,
            )

        if m_cfg.get("ridge", {}).get("enabled", True):
            t0 = time.perf_counter()
            scaler = StandardScaler().fit(x_np[tr_idx])
            x_tr_s = scaler.transform(x_np[tr_idx])
            x_cal_s = scaler.transform(x_np[cal_idx])
            x_val_s = scaler.transform(x_np[val_idx])
            x_te_s = scaler.transform(x_np[te_idx])

            best_alpha = 1.0
            best_val_rmse = float("inf")
            best_ridge: Ridge | None = None
            for alpha_val in m_cfg["ridge"].get("alphas", [0.1, 1.0, 10.0, 100.0]):
                mdl = Ridge(alpha=float(alpha_val))
                mdl.fit(x_tr_s, y_mat[tr_idx])
                vp = mdl.predict(x_val_s)
                rmse = float(np.sqrt(np.mean((vp - y_mat[val_idx]) ** 2)))
                if rmse < best_val_rmse:
                    best_val_rmse = rmse
                    best_alpha = float(alpha_val)
                    best_ridge = mdl

            assert best_ridge is not None
            p_cal = best_ridge.predict(x_cal_s)
            p_val = best_ridge.predict(x_val_s)
            p_te = best_ridge.predict(x_te_s)
            q_half = _calibrate_symmetric_conformal(y_mat[cal_idx], p_cal, nom_cov)
            v_pt, v_lo, v_hi = _apply_interval_bounds(
                p_val, q_half, target=target, pv_upper_cap=pv_upper_cap
            )
            t_pt, t_lo, t_hi = _apply_interval_bounds(
                p_te, q_half, target=target, pv_upper_cap=pv_upper_cap
            )
            val_m = _score_predictions_by_horizon(
                y_mat[val_idx],
                v_pt,
                v_lo,
                v_hi,
                nominal_coverage=nom_cov,
                reported_horizons=reported_h,
            )
            te_m = _score_predictions_by_horizon(
                y_mat[te_idx],
                t_pt,
                t_lo,
                t_hi,
                nominal_coverage=nom_cov,
                reported_horizons=reported_h,
            )
            dt_s = round(time.perf_counter() - t0, 2)

            artifact_path = out_dir / f"ridge_{target}.joblib"
            joblib.dump(
                {
                    "model_type": "ridge",
                    "target": target,
                    "scaler": scaler,
                    "model": best_ridge,
                    "feature_columns": feat_cols,
                    "conformal_half_width_w": q_half,
                    "pv_upper_cap_w": pv_upper_cap,
                    "horizon_steps": h_steps,
                    "nominal_coverage": nom_cov,
                    "best_alpha": best_alpha,
                },
                artifact_path,
            )
            target_res["models"]["ridge"] = {
                "best_alpha": best_alpha,
                "validation": val_m,
                "locked_test": te_m,
                "conformal_half_width_w": [round(float(x), 4) for x in q_half],
                "train_time_s": dt_s,
                "artifact_path": str(artifact_path).replace("\\", "/"),
                "artifact_sha256": sha256_file(artifact_path),
            }
            cal_cache[target]["ridge"] = (
                y_mat[cal_idx],
                p_cal,
                ts_series.iloc[cal_idx].to_numpy(),
            )
            test_cache[target]["ridge"] = {
                "true": y_mat[te_idx],
                "pt": t_pt,
                "lo": t_lo,
                "hi": t_hi,
            }
            print(
                f"[ridge:{target}] alpha={best_alpha} val_rmse={val_m['overall_1_to_15']['rmse_w']:.2f}W "
                f"test_rmse={te_m['overall_1_to_15']['rmse_w']:.2f}W "
                f"test_picp={te_m['overall_1_to_15']['picp']:.3f} ({dt_s}s)",
                flush=True,
            )

        if m_cfg.get("hgb", {}).get("enabled", True):
            t0 = time.perf_counter()
            hc = m_cfg["hgb"]
            sub_tr = _chronological_subsample(tr_idx, int(hc.get("max_train_rows", 180000)))
            x_tr_h, y_tr_h = x_np[sub_tr], y_mat[sub_tr]
            x_cal_h, x_val_h, x_te_h = x_np[cal_idx], x_np[val_idx], x_np[te_idx]

            models_pt: list[HistGradientBoostingRegressor] = []
            models_qlo: list[HistGradientBoostingRegressor] = []
            models_qhi: list[HistGradientBoostingRegressor] = []
            p_cal = np.empty((len(cal_idx), h_steps), dtype=np.float64)
            p_val = np.empty((len(val_idx), h_steps), dtype=np.float64)
            p_te = np.empty((len(te_idx), h_steps), dtype=np.float64)

            fit_q = bool(hc.get("fit_quantiles", True)) and target in ("pv_w", "load_w")
            q_val_lo = np.empty_like(p_val) if fit_q else None
            q_val_hi = np.empty_like(p_val) if fit_q else None
            q_te_lo = np.empty_like(p_te) if fit_q else None
            q_te_hi = np.empty_like(p_te) if fit_q else None

            for k in range(h_steps):
                reg = HistGradientBoostingRegressor(
                    loss="squared_error",
                    max_iter=int(hc.get("max_iter", 200)),
                    max_depth=int(hc.get("max_depth", 6)),
                    learning_rate=float(hc.get("learning_rate", 0.06)),
                    min_samples_leaf=int(hc.get("min_samples_leaf", 40)),
                    l2_regularization=float(hc.get("l2_regularization", 1.0)),
                    early_stopping=True,
                    validation_fraction=0.1,
                    n_iter_no_change=15,
                    random_state=seed + k,
                )
                reg.fit(x_tr_h, y_tr_h[:, k])
                models_pt.append(reg)
                p_cal[:, k] = reg.predict(x_cal_h)
                p_val[:, k] = reg.predict(x_val_h)
                p_te[:, k] = reg.predict(x_te_h)

                if fit_q:
                    rq_lo = HistGradientBoostingRegressor(
                        loss="quantile",
                        quantile=alpha / 2.0,
                        max_iter=min(120, int(hc.get("max_iter", 200))),
                        max_depth=int(hc.get("max_depth", 6)),
                        learning_rate=float(hc.get("learning_rate", 0.06)),
                        min_samples_leaf=int(hc.get("min_samples_leaf", 40)),
                        random_state=seed + 100 + k,
                    )
                    rq_hi = HistGradientBoostingRegressor(
                        loss="quantile",
                        quantile=1.0 - alpha / 2.0,
                        max_iter=min(120, int(hc.get("max_iter", 200))),
                        max_depth=int(hc.get("max_depth", 6)),
                        learning_rate=float(hc.get("learning_rate", 0.06)),
                        min_samples_leaf=int(hc.get("min_samples_leaf", 40)),
                        random_state=seed + 200 + k,
                    )
                    q_sub = _chronological_subsample(sub_tr, 60000)
                    rq_lo.fit(x_np[q_sub], y_mat[q_sub, k])
                    rq_hi.fit(x_np[q_sub], y_mat[q_sub, k])
                    models_qlo.append(rq_lo)
                    models_qhi.append(rq_hi)
                    q_val_lo[:, k] = rq_lo.predict(x_val_h)  # type: ignore[index]
                    q_val_hi[:, k] = rq_hi.predict(x_val_h)  # type: ignore[index]
                    q_te_lo[:, k] = rq_lo.predict(x_te_h)  # type: ignore[index]
                    q_te_hi[:, k] = rq_hi.predict(x_te_h)  # type: ignore[index]

                if (k + 1) in (1, 5, 10, h_steps):
                    print(
                        f"[HGB:{target}] fitted h={k + 1}/{h_steps} "
                        f"(elapsed={time.perf_counter() - t0:.1f}s)",
                        flush=True,
                    )

            q_half = _calibrate_symmetric_conformal(y_mat[cal_idx], p_cal, nom_cov)
            v_pt, v_lo, v_hi = _apply_interval_bounds(
                p_val, q_half, target=target, pv_upper_cap=pv_upper_cap
            )
            t_pt, t_lo, t_hi = _apply_interval_bounds(
                p_te, q_half, target=target, pv_upper_cap=pv_upper_cap
            )
            if (
                fit_q
                and q_te_lo is not None
                and q_te_hi is not None
                and target in ("pv_w", "load_w")
            ):
                q_te_lo = np.clip(q_te_lo, 0.0, None)
                q_te_hi = np.clip(q_te_hi, q_te_lo, pv_upper_cap if pv_upper_cap else None)
                q_val_lo = np.clip(q_val_lo, 0.0, None)  # type: ignore[arg-type]
                q_val_hi = np.clip(q_val_hi, q_val_lo, pv_upper_cap if pv_upper_cap else None)  # type: ignore[arg-type]
            val_m = _score_predictions_by_horizon(
                y_mat[val_idx],
                v_pt,
                v_lo,
                v_hi,
                nominal_coverage=nom_cov,
                reported_horizons=reported_h,
                q_lo=q_val_lo,
                q_hi=q_val_hi,
            )
            te_m = _score_predictions_by_horizon(
                y_mat[te_idx],
                t_pt,
                t_lo,
                t_hi,
                nominal_coverage=nom_cov,
                reported_horizons=reported_h,
                q_lo=q_te_lo,
                q_hi=q_te_hi,
            )

            q_only_metrics = None
            if fit_q and q_te_lo is not None and q_te_hi is not None:
                q_only_metrics = forecast_metrics(
                    y_mat[te_idx].ravel(),
                    t_pt.ravel(),
                    q_te_lo.ravel(),
                    q_te_hi.ravel(),
                    nominal_coverage=nom_cov,
                )

            dt_s = round(time.perf_counter() - t0, 2)
            artifact_path = out_dir / f"hgb_{target}.joblib"
            joblib.dump(
                {
                    "model_type": "hgb",
                    "target": target,
                    "models_pt": models_pt,
                    "models_qlo": models_qlo if fit_q else None,
                    "models_qhi": models_qhi if fit_q else None,
                    "feature_columns": feat_cols,
                    "conformal_half_width_w": q_half,
                    "pv_upper_cap_w": pv_upper_cap,
                    "horizon_steps": h_steps,
                    "nominal_coverage": nom_cov,
                },
                artifact_path,
            )
            target_res["models"]["hgb"] = {
                "validation": val_m,
                "locked_test": te_m,
                "quantile_regression_locked_test": q_only_metrics,
                "conformal_half_width_w": [round(float(x), 4) for x in q_half],
                "train_rows_used": int(len(sub_tr)),
                "train_time_s": dt_s,
                "artifact_path": str(artifact_path).replace("\\", "/"),
                "artifact_sha256": sha256_file(artifact_path),
            }
            cal_cache[target]["hgb"] = (
                y_mat[cal_idx],
                p_cal,
                ts_series.iloc[cal_idx].to_numpy(),
            )
            test_cache[target]["hgb"] = {"true": y_mat[te_idx], "pt": t_pt, "lo": t_lo, "hi": t_hi}
            print(
                f"[hgb:{target}] val_rmse={val_m['overall_1_to_15']['rmse_w']:.2f}W "
                f"test_rmse={te_m['overall_1_to_15']['rmse_w']:.2f}W "
                f"test_picp={te_m['overall_1_to_15']['picp']:.3f} ({dt_s}s)",
                flush=True,
            )

        if m_cfg.get("gru", {}).get("enabled", True):
            gc = m_cfg["gru"]
            t0 = time.perf_counter()
            seq_ok_tr = tr_idx[tr_idx >= gru_seq_len]
            stride = max(1, int(gc.get("stride", 3)))
            seq_tr = _chronological_subsample(
                seq_ok_tr[::stride], int(gc.get("max_train_windows", 90000))
            )
            seq_cal = cal_idx[cal_idx >= gru_seq_len]
            seq_val = val_idx[val_idx >= gru_seq_len]
            seq_te = te_idx[te_idx >= gru_seq_len]

            if len(seq_tr) >= 128 and len(seq_val) >= 32 and len(seq_te) >= 32:
                row_finite = np.all(np.isfinite(gru_raw_x), axis=1)
                prefix_bad = np.concatenate(([0], np.cumsum(~row_finite)))

                def _clean_seq_idx(idx_arr: np.ndarray, _pb: np.ndarray = prefix_bad) -> np.ndarray:
                    bad_cnt = _pb[idx_arr + 1] - _pb[idx_arr - gru_seq_len + 1]
                    return idx_arr[bad_cnt == 0]

                seq_tr = _clean_seq_idx(seq_tr)
                seq_cal = _clean_seq_idx(seq_cal)
                seq_val = _clean_seq_idx(seq_val)
                seq_te = _clean_seq_idx(seq_te)

            if (
                len(seq_tr) >= 128
                and len(seq_cal) >= 32
                and len(seq_val) >= 32
                and len(seq_te) >= 32
            ):
                gru = GRUForecaster(
                    seq_len=gru_seq_len,
                    hidden_size=int(gc.get("hidden_size", 64)),
                    num_layers=int(gc.get("num_layers", 2)),
                    dropout=float(gc.get("dropout", 0.15)),
                    horizon_steps=h_steps,
                    batch_size=int(gc.get("batch_size", 512)),
                    epochs=int(gc.get("epochs", 12)),
                    learning_rate=float(gc.get("learning_rate", 1.5e-3)),
                    weight_decay=float(gc.get("weight_decay", 1e-4)),
                    early_stopping_patience=int(gc.get("early_stopping_patience", 4)),
                    device_pref=dev_pref,
                    seed=seed,
                )
                ckpt_path = out_dir / f"gru_{target}.pt"
                log_path = log_dir / f"gru_{target}_training.jsonl"
                if not resume_flag and log_path.exists():
                    log_path.unlink()

                fit_info = gru.fit(
                    gru_raw_x,
                    seq_tr,
                    y_mat[seq_tr],
                    seq_val,
                    y_mat[seq_val],
                    checkpoint_path=ckpt_path,
                    log_path=log_path,
                    resume=resume_flag,
                    target_name=target,
                )
                p_cal_g = gru.predict(gru_raw_x, seq_cal)
                p_val_g = gru.predict(gru_raw_x, seq_val)
                p_te_g = gru.predict(gru_raw_x, seq_te)
                q_half_g = _calibrate_symmetric_conformal(y_mat[seq_cal], p_cal_g, nom_cov)
                v_pt, v_lo, v_hi = _apply_interval_bounds(
                    p_val_g, q_half_g, target=target, pv_upper_cap=pv_upper_cap
                )
                t_pt, t_lo, t_hi = _apply_interval_bounds(
                    p_te_g, q_half_g, target=target, pv_upper_cap=pv_upper_cap
                )
                val_m = _score_predictions_by_horizon(
                    y_mat[seq_val],
                    v_pt,
                    v_lo,
                    v_hi,
                    nominal_coverage=nom_cov,
                    reported_horizons=reported_h,
                )
                te_m = _score_predictions_by_horizon(
                    y_mat[seq_te],
                    t_pt,
                    t_lo,
                    t_hi,
                    nominal_coverage=nom_cov,
                    reported_horizons=reported_h,
                )
                dt_s = round(time.perf_counter() - t0, 2)

                meta_path = out_dir / f"gru_{target}_meta.json"
                meta_path.write_text(
                    json.dumps(
                        {
                            "target": target,
                            "raw_feature_names": gru_raw_names,
                            "seq_len": gru_seq_len,
                            "conformal_half_width_w": [float(x) for x in q_half_g],
                            "pv_upper_cap_w": pv_upper_cap,
                            "horizon_steps": h_steps,
                            "nominal_coverage": nom_cov,
                            "fit_info": {k: v for k, v in fit_info.items() if k != "history"},
                            "checkpoint_sha256": sha256_file(ckpt_path),
                        },
                        indent=2,
                    ),
                    encoding="utf-8",
                )
                target_res["models"]["gru"] = {
                    "validation": val_m,
                    "locked_test": te_m,
                    "conformal_half_width_w": [round(float(x), 4) for x in q_half_g],
                    "train_windows_used": int(len(seq_tr)),
                    "train_time_s": dt_s,
                    "fit_info": fit_info,
                    "artifact_path": str(ckpt_path).replace("\\", "/"),
                    "artifact_sha256": sha256_file(ckpt_path),
                }
                cal_cache[target]["gru"] = (
                    y_mat[seq_cal],
                    p_cal_g,
                    ts_series.iloc[seq_cal].to_numpy(),
                )
                test_cache[target]["gru"] = {
                    "true": y_mat[seq_te],
                    "pt": t_pt,
                    "lo": t_lo,
                    "hi": t_hi,
                    "timestamps": ts_series.iloc[seq_te].to_numpy(),
                }
                print(
                    f"[gru:{target}] dev={fit_info['device_used']} best_ep={fit_info['best_epoch']} "
                    f"val_rmse={val_m['overall_1_to_15']['rmse_w']:.2f}W "
                    f"test_rmse={te_m['overall_1_to_15']['rmse_w']:.2f}W "
                    f"test_picp={te_m['overall_1_to_15']['picp']:.3f} ({dt_s}s)",
                    flush=True,
                )
            else:
                print(
                    f"[gru:{target}] Skipped (insufficient contiguous sequence windows).",
                    flush=True,
                )

        best_name = min(
            target_res["models"].keys(),
            key=lambda mn: target_res["models"][mn]["validation"]["overall_1_to_15"]["rmse_w"],
        )
        results["selected_models"][target] = {
            "model_name": best_name,
            "selection_criterion": "lowest validation overall 1..15 min RMSE (W)",
            "validation_rmse_w": target_res["models"][best_name]["validation"]["overall_1_to_15"][
                "rmse_w"
            ],
            "locked_test_rmse_w": target_res["models"][best_name]["locked_test"]["overall_1_to_15"][
                "rmse_w"
            ],
            "locked_test_picp": target_res["models"][best_name]["locked_test"]["overall_1_to_15"][
                "picp"
            ],
        }
        results["targets"][target] = target_res

        chosen_te = test_cache[target][best_name]
        save_n = min(4320, len(chosen_te["true"]))
        saved_ts = chosen_te.get("timestamps", ts_series.iloc[te_idx].to_numpy())
        np.savez_compressed(
            out_dir / f"test_preds_{target}.npz",
            timestamps_iso=np.array([str(t) for t in saved_ts[:save_n]], dtype=str),
            y_true=chosen_te["true"][:save_n].astype(np.float32),
            y_pred=chosen_te["pt"][:save_n].astype(np.float32),
            y_lower=chosen_te["lo"][:save_n].astype(np.float32),
            y_upper=chosen_te["hi"][:save_n].astype(np.float32),
            model_name=best_name,
        )

    if "pv_w" in results["selected_models"] and "load_w" in results["selected_models"]:
        pv_best = results["selected_models"]["pv_w"]["model_name"]
        ld_best = results["selected_models"]["load_w"]["model_name"]
        pv_pair = cal_cache["pv_w"][pv_best]
        ld_pair = cal_cache["load_w"][ld_best]
        blk_source = f"pv={pv_best},load={ld_best}"
        blocks = _extract_error_blocks(
            pv_pair[0],
            pv_pair[1],
            ld_pair[0],
            ld_pair[1],
            pv_timestamps=pv_pair[2],
            load_timestamps=ld_pair[2],
            max_blocks=int(u_cfg.get("max_error_blocks", 600)),
        )
        np.save(out_dir / "calibration_error_blocks.npy", blocks)

        # Also save regime-conditioned calibration error library (strictly causal issue-time labels)
        pv_ts_idx = pd.to_datetime(pd.Index(pv_pair[2]), utc=True)
        ld_ts_idx = pd.to_datetime(pd.Index(ld_pair[2]), utc=True)
        pv_pos_map = {ts: i for i, ts in enumerate(pv_ts_idx)}
        c_pairs = [(pv_pos_map[ts], j) for j, ts in enumerate(ld_ts_idx) if ts in pv_pos_map]
        c_pairs.sort(key=lambda pair: ld_ts_idx[pair[1]])
        regime_arrays: dict[str, np.ndarray] = {}
        if c_pairs:
            pi = np.array([p[0] for p in c_pairs], dtype=np.int64)
            li = np.array([p[1] for p in c_pairs], dtype=np.int64)
            all_err = (ld_pair[0][li] - pv_pair[0][pi]) - (ld_pair[1][li] - pv_pair[1][pi])
            net_fc_cal = ld_pair[1][li] - pv_pair[1][pi]
            pv_fc_mean = np.mean(pv_pair[1][pi], axis=1)
            fc_span = np.max(net_fc_cal, axis=1) - np.min(net_fc_cal, axis=1)
            finite_mask = (
                np.all(np.isfinite(all_err), axis=1)
                & np.isfinite(pv_fc_mean)
                & np.isfinite(fc_span)
            )
            all_err = all_err[finite_mask]
            pv_fc_mean = pv_fc_mean[finite_mask]
            fc_span = fc_span[finite_mask]
            max_rb = int(u_cfg.get("max_error_blocks", 600))
            masks = {
                "ramp_volatile": fc_span >= 22.0,
                "night_calm": (fc_span < 22.0) & (pv_fc_mean <= 10.0),
                "day_steady": (fc_span < 22.0) & (pv_fc_mean > 10.0),
            }
            for rname, rmask in masks.items():
                sub = all_err[rmask]
                if len(sub) > 0:
                    stride = max(1, len(sub) // max_rb)
                    regime_arrays[rname] = sub[::stride][:max_rb].astype(np.float32)
            np.savez_compressed(out_dir / "calibration_error_regimes.npz", **regime_arrays)

        results["error_blocks"] = {
            "path": str(out_dir / "calibration_error_blocks.npy").replace("\\", "/"),
            "regimes_path": str(out_dir / "calibration_error_regimes.npz").replace("\\", "/"),
            "regime_shapes": {k: list(v.shape) for k, v in regime_arrays.items()},
            "shape": list(blocks.shape),
            "source_models": blk_source,
            "alignment": "exact_utc_issue_timestamp_inner_join",
        }

        if "net_demand_w" in results["selected_models"]:
            net_best = results["selected_models"]["net_demand_w"]["model_name"]
            pv_t = test_cache["pv_w"].get(pv_best)
            ld_t = test_cache["load_w"].get(ld_best)
            nd_t = test_cache["net_demand_w"].get(net_best)
            if pv_t and ld_t and nd_t:
                n_cmp = min(len(pv_t["true"]), len(ld_t["true"]))
                indirect_true = ld_t["true"][:n_cmp] - pv_t["true"][:n_cmp]
                indirect_pred = ld_t["pt"][:n_cmp] - pv_t["pt"][:n_cmp]
                results["net_demand_comparison"] = {
                    "indirect_separate_models": forecast_metrics(
                        indirect_true.ravel(), indirect_pred.ravel()
                    ),
                    "direct_net_demand_model": forecast_metrics(
                        nd_t["true"].ravel(), nd_t["pt"].ravel()
                    ),
                    "indirect_models_used": {"pv_w": pv_best, "load_w": ld_best},
                    "direct_model_used": net_best,
                }

    reg_path = out_dir / "registry.json"
    reg_path.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(f"\n[train] Saved registry & metrics to {reg_path}", flush=True)
    return results


def evaluate_all_models(
    forecast_config_path: str | Path = "configs/forecast.yaml",
) -> dict[str, Any]:
    """Read saved locked-test evaluation metrics from models/registry.json."""
    cfg = load_yaml(forecast_config_path)
    reg_path = Path(cfg.get("output_dir", "models")) / "registry.json"
    if not reg_path.exists():
        raise FileNotFoundError(f"Model registry missing: {reg_path}. Run training first.")
    return json.loads(reg_path.read_text(encoding="utf-8"))


def load_model_bundle(model_dir: str | Path = "models") -> dict[str, Any]:
    """Load selected models + calibration error blocks for live replay/API inference."""
    mdir = Path(model_dir)
    reg_path = mdir / "registry.json"
    if not reg_path.exists():
        return {"available": False}
    reg = json.loads(reg_path.read_text(encoding="utf-8"))
    bundle: dict[str, Any] = {
        "available": True,
        "registry": reg,
        "models": {},
        "error_blocks": None,
        "regime_blocks": None,
    }
    eb_path = mdir / "calibration_error_blocks.npy"
    if eb_path.exists():
        bundle["error_blocks"] = np.load(eb_path)
    rb_path = mdir / "calibration_error_regimes.npz"
    if rb_path.exists():
        with np.load(rb_path) as rb_data:
            bundle["regime_blocks"] = {
                k: np.asarray(rb_data[k], dtype=float) for k in rb_data.files
            }
    for target in ("pv_w", "load_w"):
        if target in reg.get("selected_models", {}):
            mn = reg["selected_models"][target]["model_name"]
            if mn == "gru" and (mdir / f"gru_{target}.pt").exists():
                meta = json.loads((mdir / f"gru_{target}_meta.json").read_text(encoding="utf-8"))
                bundle["models"][target] = {
                    "type": "gru",
                    "name": f"gru_{target}",
                    "model": GRUForecaster.load(mdir / f"gru_{target}.pt", device_pref="auto"),
                    "meta": meta,
                }
            elif mn in ("hgb", "ridge") and (mdir / f"{mn}_{target}.joblib").exists():
                bundle["models"][target] = {
                    "type": mn,
                    "name": f"{mn}_{target}",
                    "artifact": joblib.load(mdir / f"{mn}_{target}.joblib"),
                }
            else:
                bundle["models"][target] = {
                    "type": "persistence",
                    "name": f"persistence_{target}",
                }
    return bundle


def predict_horizon_for_step(
    df_history: pd.DataFrame,
    issue_idx: int,
    target: str,
    bundle: dict[str, Any],
    *,
    horizon_steps: int = 15,
) -> tuple[list[float], list[float], list[float], str]:
    """Produce (point_w, lower_w, upper_w, model_version) using ONLY rows <= issue_idx."""
    window = df_history.iloc[max(0, issue_idx - 120) : issue_idx + 1]
    if target not in bundle.get("models", {}) or len(window) < 62:
        now_val = float(max(0.0, window[target].iloc[-1])) if len(window) else 0.0
        half = max(15.0, 0.15 * now_val)
        pt = [now_val] * horizon_steps
        lo = [max(0.0, now_val - half)] * horizon_steps
        hi = [now_val + half] * horizon_steps
        return pt, lo, hi, "persistence_fallback_v1"

    entry = bundle["models"][target]
    mtype = entry["type"]
    if mtype == "persistence":
        now_val = float(max(0.0, window[target].iloc[-1]))
        half = max(15.0, 0.15 * now_val)
        return (
            [now_val] * horizon_steps,
            [max(0.0, now_val - half)] * horizon_steps,
            [now_val + half] * horizon_steps,
            f"persistence_{target}",
        )

    if mtype == "gru":
        gru: GRUForecaster = entry["model"]
        meta = entry["meta"]
        raw_x, _ = _build_gru_raw_features(window)
        if len(raw_x) < gru.seq_len or not np.all(np.isfinite(raw_x[-gru.seq_len :])):
            now_val = float(max(0.0, window[target].iloc[-1]))
            half = max(15.0, 0.15 * now_val)
            return (
                [now_val] * horizon_steps,
                [max(0.0, now_val - half)] * horizon_steps,
                [now_val + half] * horizon_steps,
                "persistence_fallback_v1",
            )
        pred = gru.predict(raw_x, np.array([len(raw_x) - 1]))
        qh = np.asarray(meta["conformal_half_width_w"], dtype=np.float64)
        pt, lo, hi = _apply_interval_bounds(
            pred, qh, target=target, pv_upper_cap=meta.get("pv_upper_cap_w")
        )
        return pt[0].tolist(), lo[0].tolist(), hi[0].tolist(), f"gru_{target}_v1"

    art = entry["artifact"]
    feat_df, _ = build_feature_matrix(window)
    cols = art["feature_columns"]
    x_row = feat_df[cols].iloc[[-1]].to_numpy(dtype=np.float32)
    if not np.all(np.isfinite(x_row)):
        now_val = float(max(0.0, window[target].iloc[-1]))
        half = max(15.0, 0.15 * now_val)
        return (
            [now_val] * horizon_steps,
            [max(0.0, now_val - half)] * horizon_steps,
            [now_val + half] * horizon_steps,
            "persistence_fallback_v1",
        )
    if mtype == "ridge":
        x_s = art["scaler"].transform(x_row)
        pred = art["model"].predict(x_s)
    else:
        pred = np.column_stack([m.predict(x_row) for m in art["models_pt"]])
    qh = np.asarray(art["conformal_half_width_w"], dtype=np.float64)
    pt, lo, hi = _apply_interval_bounds(
        pred, qh, target=target, pv_upper_cap=art.get("pv_upper_cap_w")
    )
    return pt[0].tolist(), lo[0].tolist(), hi[0].tolist(), f"{mtype}_{target}_v1"
