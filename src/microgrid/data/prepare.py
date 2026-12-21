"""Memory-safe inspection, cleaning, audit, and chronological splitting for NIST NZERTF."""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from microgrid.config import load_yaml, sha256_file
from microgrid.plant.scenarios import generate_scenario


def _read_csv_header(path: Path) -> list[str]:
    with path.open("r", encoding="utf-8", errors="replace") as fh:
        line = fh.readline().strip()
    return [c.strip().strip('"') for c in line.split(",") if c.strip()]


def inspect_raw_nist(data_config_path: str | Path = "configs/data.yaml") -> dict[str, Any]:
    """Inspect downloaded NIST NZERTF metadata & CSV headers without loading full tables."""
    cfg = load_yaml(data_config_path)
    raw_dir = Path(cfg["raw_dir"])
    files_cfg: dict[str, str] = cfg["files"]

    report: dict[str, Any] = {
        "dataset_name": cfg["dataset_name"],
        "raw_dir": str(raw_dir).replace("\\", "/"),
        "files": {},
        "metadata_preview": [],
        "candidate_pv_columns": [],
        "candidate_load_columns": [],
        "candidate_weather_columns": [],
    }

    for key, fname in files_cfg.items():
        p = raw_dir / fname
        if not p.exists():
            report["files"][key] = {"exists": False, "path": str(p).replace("\\", "/")}
            continue
        cols = _read_csv_header(p)
        report["files"][key] = {
            "exists": True,
            "path": str(p).replace("\\", "/"),
            "size_mb": round(p.stat().st_size / (1024 * 1024), 3),
            "column_count": len(cols),
            "columns": cols,
        }
        if key == "pv":
            report["candidate_pv_columns"] = [
                c
                for c in cols
                if any(tok in c.lower() for tok in ("pv", "power", "ac", "inv", "gen"))
            ]
        elif key == "elec":
            report["candidate_load_columns"] = [
                c
                for c in cols
                if any(
                    tok in c.lower()
                    for tok in ("load", "total", "elec", "power", "grid", "main", "pv", "net")
                )
            ]
        elif key == "weather":
            report["candidate_weather_columns"] = [
                c
                for c in cols
                if any(
                    tok in c.lower()
                    for tok in ("irrad", "solar", "temp", "wind", "rh", "hum", "pyran")
                )
            ]

    meta_path = raw_dir / files_cfg.get("metadata", "Metadata-minute.csv")
    if meta_path.exists():
        meta_df = pd.read_csv(meta_path, encoding="utf-8", low_memory=False)
        report["metadata_columns"] = list(meta_df.columns)
        report["metadata_row_count"] = int(len(meta_df))
        # Search relevant rows mentioning PV / power / elec / irrad / outdoor temp / wind
        mask = (
            meta_df.astype(str)
            .apply(
                lambda col: col.str.contains(
                    r"PV|Power|Load|Grid|Total|Irrad|Solar|Temp|Wind|Timestamp|Unit",
                    case=False,
                    na=False,
                )
            )
            .any(axis=1)
        )
        sub = meta_df.loc[mask].head(120)
        report["metadata_preview"] = sub.fillna("").to_dict(orient="records")

    out_path = Path("data/manifests/nist_inspection.json")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def _auto_pick_column(
    columns: list[str], preferred: list[str], fallback_tokens: list[str]
) -> str | None:
    cols_lower = {c.lower(): c for c in columns}
    for cand in preferred:
        if cand.lower() in cols_lower:
            return cols_lower[cand.lower()]
    for c in columns:
        cl = c.lower()
        if all(tok in cl for tok in fallback_tokens):
            return c
    return None


def _parse_nist_timestamps_to_utc(raw_ts: pd.Series, source_tz: str) -> tuple[pd.Series, pd.Series]:
    """Parse local or UTC timestamps robustly with DST handling.

    Returns (timestamp_utc, original_timestamp_str).
    """
    orig = raw_ts.astype(str)
    parsed = pd.to_datetime(orig, errors="coerce")
    if parsed.dt.tz is not None:
        return parsed.dt.tz_convert("UTC"), orig

    # NIST NZERTF Year 2 timestamps are typically in local standard/DST time or UTC; check for DST fold duplicates
    # Using ambiguous='infer' with fallback to NaT/false avoids silent wrong shifts.
    try:
        localized = parsed.dt.tz_localize(source_tz, ambiguous="NaT", nonexistent="NaT")
        # If ambiguous/nonexistent dropped rows, mark only valid parsed ones; check fraction
        na_extra = localized.isna().sum() - parsed.isna().sum()
        if na_extra > 200:
            # Likely already standard time (EST fixed) without DST shift!
            localized = parsed.dt.tz_localize("Etc/GMT+5")
    except Exception:
        localized = parsed.dt.tz_localize("Etc/GMT+5")
    return localized.dt.tz_convert("UTC"), orig


def audit_dataframe(
    df: pd.DataFrame, *, scale_factor: float = 1.0, raw_cols: bool = True
) -> dict[str, Any]:
    """Produce structured data quality audit report."""
    n = int(len(df))
    pv_col = "pv_w_raw" if (raw_cols and "pv_w_raw" in df.columns) else "pv_w"
    load_col = "load_w_raw" if (raw_cols and "load_w_raw" in df.columns) else "load_w"

    def _stats(col: str) -> dict[str, Any]:
        s = pd.to_numeric(df[col], errors="coerce")
        valid = s.dropna()
        if valid.empty:
            return {"count_valid": 0, "missing_count": n, "missing_pct": 100.0}
        return {
            "count_valid": int(valid.shape[0]),
            "missing_count": int(s.isna().sum()),
            "missing_pct": round(100.0 * float(s.isna().sum()) / max(1, n), 3),
            "min": round(float(valid.min()), 3),
            "p50": round(float(valid.median()), 3),
            "p95": round(float(valid.quantile(0.95)), 3),
            "max": round(float(valid.max()), 3),
            "mean": round(float(valid.mean()), 3),
            "std": round(float(valid.std()), 3),
            "zero_count": int((valid == 0.0).sum()),
            "negative_count": int((valid < 0.0).sum()),
        }

    # Check largest contiguous missing gap
    both_missing = df[pv_col].isna() | df[load_col].isna()
    max_gap = 0
    cur = 0
    for m in both_missing.to_numpy():
        if m:
            cur += 1
            if cur > max_gap:
                max_gap = cur
        else:
            cur = 0

    return {
        "row_count": n,
        "date_start_utc": str(df["timestamp_utc"].min()) if n else None,
        "date_end_utc": str(df["timestamp_utc"].max()) if n else None,
        "scale_factor": scale_factor,
        "duplicate_timestamps_dropped": int(df.attrs.get("duplicate_timestamps_dropped", 0)),
        "longest_missing_gap_minutes": int(max_gap),
        "quality_counts": {k: int(v) for k, v in df["quality"].value_counts(dropna=False).items()}
        if "quality" in df.columns
        else {},
        "stats_raw": {
            pv_col: _stats(pv_col),
            load_col: _stats(load_col),
        },
        "stats_scaled": {
            "pv_w": _stats("pv_w"),
            "load_w": _stats("load_w"),
        }
        if "pv_w" in df.columns and "load_w" in df.columns
        else {},
        "weather_stats": {
            c: _stats(c)
            for c in ("irradiance_wm2", "ambient_temp_c", "wind_speed_ms")
            if c in df.columns
        },
    }


def _compare_imputation_policies(
    df_train: pd.DataFrame, col: str, max_gap: int = 3
) -> dict[str, Any]:
    """Compare zero-fill (forbidden baseline) vs ffill vs short-gap linear via masked real samples."""
    s = df_train[col].copy()
    observed_idx = s.dropna().index
    if len(observed_idx) < 500:
        return {"status": "insufficient_rows"}

    rng = np.random.default_rng(42)
    # Pick deterministic masked 1-to-3 minute blocks inside observed regions
    candidates = observed_idx[10 : len(observed_idx) - 10]
    chosen = rng.choice(candidates, size=min(400, len(candidates) // 10), replace=False)
    truth_mask = pd.Series(False, index=s.index)
    masked = s.copy()
    for pos in chosen:
        if (
            pos + 2 in s.index
            and s.loc[pos : pos + 2].notna().all()
            and s.loc[pos - 1] == s.loc[pos - 1]
        ):
            masked.loc[pos : pos + 2] = np.nan
            truth_mask.loc[pos : pos + 2] = True
    if truth_mask.sum() == 0:
        return {"status": "no_mask_candidates"}

    true_vals = s.loc[truth_mask].to_numpy(dtype=float)
    lin = (
        masked.interpolate(method="linear", limit=max_gap, limit_area="inside")
        .loc[truth_mask]
        .to_numpy(dtype=float)
    )
    ff = masked.ffill(limit=max_gap).loc[truth_mask].to_numpy(dtype=float)
    zf = masked.fillna(0.0).loc[truth_mask].to_numpy(dtype=float)

    def _err(pred: np.ndarray) -> dict[str, float]:
        ok = np.isfinite(pred)
        diff = pred[ok] - true_vals[ok]
        return {
            "mae": round(float(np.mean(np.abs(diff))), 4),
            "rmse": round(float(np.sqrt(np.mean(diff**2))), 4),
            "filled_pct": round(100.0 * float(ok.mean()), 2),
        }

    return {
        "column": col,
        "masked_samples": int(truth_mask.sum()),
        "short_gap_linear": _err(lin),
        "forward_fill": _err(ff),
        "zero_fill_forbidden": _err(zf),
    }


def _assign_chronological_splits(n: int, splits_cfg: dict[str, float]) -> np.ndarray:
    t_end = int(math.floor(n * float(splits_cfg["train_frac"])))
    c_end = t_end + int(math.floor(n * float(splits_cfg["calibration_frac"])))
    v_end = c_end + int(math.floor(n * float(splits_cfg["validation_frac"])))
    labels = np.full(n, "locked_test", dtype=object)
    labels[:t_end] = "train"
    labels[t_end:c_end] = "calibration"
    labels[c_end:v_end] = "validation"
    return labels


def prepare_nist_dataset(
    data_config_path: str | Path = "configs/data.yaml",
    *,
    pv_col_override: str | None = None,
    load_col_override: str | None = None,
    ts_col_override: str | None = None,
    irrad_col_override: str | None = None,
    temp_col_override: str | None = None,
    wind_col_override: str | None = None,
) -> dict[str, Any]:
    """Load only required NIST NZERTF columns, validate units/timezone, clean, audit, and split."""
    cfg = load_yaml(data_config_path)
    raw_dir = Path(cfg["raw_dir"])
    proc_dir = Path(cfg["processed_dir"])
    proc_dir.mkdir(parents=True, exist_ok=True)
    files_cfg = cfg["files"]

    elec_path = raw_dir / files_cfg["elec"]
    pv_path = raw_dir / files_cfg["pv"]
    weather_path = raw_dir / files_cfg["weather"]
    for p in (elec_path, pv_path):
        if not p.exists():
            raise FileNotFoundError(
                f"Required raw file missing: {p}. Run `python -m microgrid.cli data download` first."
            )

    elec_cols = _read_csv_header(elec_path)
    pv_cols = _read_csv_header(pv_path)
    wx_cols = _read_csv_header(weather_path) if weather_path.exists() else []

    sel = cfg.get("selected_columns", {}) or {}
    ts_col = (
        ts_col_override
        or sel.get("timestamp")
        or _auto_pick_column(elec_cols, ["Timestamp", "timestamp", "DateTime"], ["time"])
    )
    # Verified NIST NZERTF standard names checked alongside auto-pick
    pv_col = (
        pv_col_override
        or sel.get("pv_w")
        or _auto_pick_column(
            pv_cols,
            ["PV_PowerTotal", "PV_Power", "Elec_PowerPV", "PV_GenPower"],
            ["pv", "power"],
        )
    )
    if pv_col is None:
        pv_col = _auto_pick_column(
            elec_cols, ["Elec_PowerPV", "PV_PowerTotal", "PowerPV"], ["pv", "power"]
        )
        pv_source = elec_path
    else:
        pv_source = pv_path

    load_col = (
        load_col_override
        or sel.get("load_w")
        or _auto_pick_column(
            elec_cols,
            [
                "Elec_PowerLoad",
                "Load_PowerTotal",
                "Elec_PowerTotal",
                "Elec_PowerMain",
                "Elec_PowerTotalLoad",
            ],
            ["elec", "power", "load"],
        )
    )
    if load_col is None:
        load_col = _auto_pick_column(elec_cols, ["Elec_PowerTotal"], ["power", "total"])

    irrad_col = (
        irrad_col_override
        or sel.get("irradiance_wm2")
        or _auto_pick_column(
            wx_cols,
            ["OutEnv_Irrad", "OutEnv_SolarRad", "OutEnv_Pyranometer"],
            ["irrad"],
        )
    )
    temp_col = (
        temp_col_override
        or sel.get("ambient_temp_c")
        or _auto_pick_column(
            wx_cols,
            ["OutEnv_Temp", "OutEnv_DryBulbTemp", "OutEnv_AmbientTemp"],
            ["temp"],
        )
    )
    wind_col = (
        wind_col_override
        or sel.get("wind_speed_ms")
        or _auto_pick_column(
            wx_cols,
            ["OutEnv_WindSpeed", "OutEnv_WindSpd"],
            ["wind"],
        )
    )

    if not ts_col or not pv_col or not load_col:
        raise ValueError(
            f"Could not auto-resolve mandatory columns: ts={ts_col}, pv={pv_col}, load={load_col}. "
            f"Inspect `data/manifests/nist_inspection.json` and specify overrides in configs/data.yaml."
        )

    print(
        f"[prepare] Using columns: ts={ts_col}, pv={pv_col} ({pv_source.name}), "
        f"load={load_col} ({elec_path.name}), irrad={irrad_col}, temp={temp_col}, wind={wind_col}",
        flush=True,
    )

    # Check metadata for units to detect kW vs W or cumulative Wh/kWh
    meta_path = raw_dir / files_cfg.get("metadata", "Metadata-minute.csv")
    col_units: dict[str, str] = {}
    if meta_path.exists():
        meta = pd.read_csv(meta_path, encoding="utf-8", low_memory=False)
        name_col = next(
            (
                c
                for c in meta.columns
                if "name" in c.lower() or "variable" in c.lower() or "channel" in c.lower()
            ),
            meta.columns[0],
        )
        unit_col = next((c for c in meta.columns if "unit" in c.lower()), None)
        if unit_col:
            for _, row in meta.iterrows():
                cname = str(row[name_col]).strip()
                if cname in (pv_col, load_col, irrad_col, temp_col, wind_col):
                    col_units[cname] = str(row[unit_col]).strip()

    # Load only selected columns (low RAM footprint)
    elec_use = list(
        dict.fromkeys([ts_col, load_col] + ([pv_col] if pv_source == elec_path else []))
    )
    elec_df = pd.read_csv(
        elec_path, usecols=elec_use, na_values=["NA", "NaN", "null", ""], low_memory=False
    )
    elec_df["timestamp_utc"], elec_df["timestamp_orig"] = _parse_nist_timestamps_to_utc(
        elec_df[ts_col], cfg.get("source_timezone", "America/New_York")
    )
    elec_df = elec_df.dropna(subset=["timestamp_utc"])
    dup_elec = int(elec_df.duplicated(subset=["timestamp_utc"]).sum())
    elec_df = elec_df.drop_duplicates(subset=["timestamp_utc"], keep="first").sort_values(
        "timestamp_utc"
    )

    if pv_source == pv_path:
        pv_ts_col = (
            _auto_pick_column(pv_cols, [ts_col, "Timestamp", "timestamp"], ["time"]) or ts_col
        )
        pv_df = pd.read_csv(
            pv_path,
            usecols=[pv_ts_col, pv_col],
            na_values=["NA", "NaN", "null", ""],
            low_memory=False,
        )
        pv_df["timestamp_utc"], _ = _parse_nist_timestamps_to_utc(
            pv_df[pv_ts_col], cfg.get("source_timezone", "America/New_York")
        )
        pv_df = pv_df.dropna(subset=["timestamp_utc"]).drop_duplicates(
            subset=["timestamp_utc"], keep="first"
        )
        df = elec_df[["timestamp_utc", "timestamp_orig", load_col]].merge(
            pv_df[["timestamp_utc", pv_col]], on="timestamp_utc", how="outer"
        )
    else:
        df = elec_df[["timestamp_utc", "timestamp_orig", load_col, pv_col]].copy()

    if weather_path.exists() and (irrad_col or temp_col or wind_col):
        wx_ts_col = (
            _auto_pick_column(wx_cols, [ts_col, "Timestamp", "timestamp"], ["time"]) or ts_col
        )
        wx_use = [wx_ts_col] + [c for c in (irrad_col, temp_col, wind_col) if c]
        wx_df = pd.read_csv(
            weather_path, usecols=wx_use, na_values=["NA", "NaN", "null", ""], low_memory=False
        )
        wx_df["timestamp_utc"], _ = _parse_nist_timestamps_to_utc(
            wx_df[wx_ts_col], cfg.get("source_timezone", "America/New_York")
        )
        wx_df = wx_df.dropna(subset=["timestamp_utc"]).drop_duplicates(
            subset=["timestamp_utc"], keep="first"
        )
        rename_wx = {}
        if irrad_col:
            rename_wx[irrad_col] = "irradiance_wm2"
        if temp_col:
            rename_wx[temp_col] = "ambient_temp_c"
        if wind_col:
            rename_wx[wind_col] = "wind_speed_ms"
        wx_df = wx_df.rename(columns=rename_wx)
        keep_wx = ["timestamp_utc"] + list(rename_wx.values())
        df = df.merge(wx_df[keep_wx], on="timestamp_utc", how="left")

    df = df.rename(columns={pv_col: "pv_w_raw", load_col: "load_w_raw"}).sort_values(
        "timestamp_utc"
    )

    # Convert units if metadata indicates kW
    pv_unit = col_units.get(pv_col, "W")
    load_unit = col_units.get(load_col, "W")
    if "kw" in pv_unit.lower() and "kwh" not in pv_unit.lower():
        df["pv_w_raw"] = pd.to_numeric(df["pv_w_raw"], errors="coerce") * 1000.0
    else:
        df["pv_w_raw"] = pd.to_numeric(df["pv_w_raw"], errors="coerce")
    if "kw" in load_unit.lower() and "kwh" not in load_unit.lower():
        df["load_w_raw"] = pd.to_numeric(df["load_w_raw"], errors="coerce") * 1000.0
    else:
        df["load_w_raw"] = pd.to_numeric(df["load_w_raw"], errors="coerce")

    # If PV readings are negative (generator sign convention in some power meters), detect & document explicitly!
    pv_valid_raw = df["pv_w_raw"].dropna()
    pv_sign_flipped = False
    if (
        len(pv_valid_raw) > 100
        and pv_valid_raw.median() <= 0.0
        and pv_valid_raw.quantile(0.05) < -100.0
    ):
        print(
            f"[prepare] Detected negative generator convention on {pv_col} (p05={pv_valid_raw.quantile(0.05):.1f}); flipping sign to positive generation.",
            flush=True,
        )
        df["pv_w_raw"] = -df["pv_w_raw"]
        pv_sign_flipped = True

    # Handle exact 1-minute UTC grid alignment
    t_start = df["timestamp_utc"].min().floor("min")
    t_end = df["timestamp_utc"].max().ceil("min")
    full_grid = pd.date_range(t_start, t_end, freq="1min", tz="UTC")
    df["timestamp_utc"] = df["timestamp_utc"].dt.round("min")
    dup_after_round = int(df.duplicated(subset=["timestamp_utc"]).sum())
    df = (
        df.drop_duplicates(subset=["timestamp_utc"], keep="first")
        .set_index("timestamp_utc")
        .reindex(full_grid)
    )
    df.index.name = "timestamp_utc"
    df = df.reset_index()

    # Check physical bounds and mark channel quality WITHOUT silently replacing missing with zero
    qb = cfg.get("quality_bounds", {})
    pv_max = float(qb.get("pv_w_max", 15000.0))
    load_max = float(qb.get("load_w_max", 30000.0))

    # Allow tiny meter standby noise (-50..0 W) to be flagged & clamped separately only for PV
    pv_raw_s = df["pv_w_raw"].astype(float)
    load_raw_s = df["load_w_raw"].astype(float)

    pv_qual = np.full(len(df), "valid", dtype=object)
    load_qual = np.full(len(df), "valid", dtype=object)

    pv_qual[pv_raw_s.isna()] = "missing"
    pv_qual[~np.isfinite(pv_raw_s.fillna(0.0))] = "invalid"
    pv_qual[(pv_raw_s < -50.0) | (pv_raw_s > pv_max)] = "invalid"
    pv_qual[(pv_raw_s < 0.0) & (pv_raw_s >= -50.0)] = "clamped_standby"

    load_qual[load_raw_s.isna()] = "missing"
    load_qual[~np.isfinite(load_raw_s.fillna(0.0))] = "invalid"
    load_qual[(load_raw_s < 0.0) | (load_raw_s > load_max)] = "invalid"

    # Keep clean observed columns (NaN where missing/invalid)
    df["pv_w_obs"] = np.where(
        pv_qual == "valid",
        pv_raw_s,
        np.where(pv_qual == "clamped_standby", 0.0, np.nan),
    )
    df["load_w_obs"] = np.where(load_qual == "valid", load_raw_s, np.nan)

    # Compare imputation strategies on train portion before applying short-gap linear policy
    splits_cfg = cfg["splits"]
    split_labels = _assign_chronological_splits(len(df), splits_cfg)
    df["split"] = split_labels

    train_sub = df.loc[df["split"] == "train"]
    max_gap = int(cfg.get("imputation", {}).get("max_gap_minutes", 3))
    imp_cmp = {
        "pv_w_obs": _compare_imputation_policies(train_sub, "pv_w_obs", max_gap=max_gap),
        "load_w_obs": _compare_imputation_policies(train_sub, "load_w_obs", max_gap=max_gap),
    }

    # Apply short-gap linear imputation ONLY for past feature continuity; preserve target_observed flags!
    pv_filled = df["pv_w_obs"].interpolate(method="linear", limit=max_gap, limit_area="inside")
    load_filled = df["load_w_obs"].interpolate(method="linear", limit=max_gap, limit_area="inside")

    pv_imputed = df["pv_w_obs"].isna() & pv_filled.notna()
    load_imputed = df["load_w_obs"].isna() & load_filled.notna()
    df["pv_w_raw"] = pv_filled
    df["load_w_raw"] = load_filled
    df["pv_observed"] = df["pv_w_obs"].notna()
    df["load_observed"] = df["load_w_obs"].notna()
    df["is_imputed"] = pv_imputed | load_imputed

    # Weather short-gap interpolation for features (never replaces long gaps with zero)
    for wcol in ("irradiance_wm2", "ambient_temp_c", "wind_speed_ms"):
        if wcol in df.columns:
            ws = pd.to_numeric(df[wcol], errors="coerce")
            if wcol == "irradiance_wm2":
                ws = ws.where(
                    (ws >= -10.0) & (ws <= float(qb.get("irradiance_wm2_max", 1500.0))), np.nan
                )
                ws = ws.clip(lower=0.0)
            df[wcol] = ws.interpolate(method="linear", limit=max_gap, limit_area="inside").astype(
                "float32"
            )

    # Apply uniform building-scale simulation factor (preserves PV-to-load ratio)
    scale = float(cfg.get("scale_factor", 1.0))
    df["pv_w"] = (df["pv_w_raw"] * scale).astype("float32")
    df["load_w"] = (df["load_w_raw"] * scale).astype("float32")
    df["pv_w_raw"] = df["pv_w_raw"].astype("float32")
    df["load_w_raw"] = df["load_w_raw"].astype("float32")
    df["pv_quality"] = np.where(pv_imputed, "imputed", pv_qual)
    df["load_quality"] = np.where(load_imputed, "imputed", load_qual)

    overall_q = np.full(len(df), "valid", dtype=object)
    overall_q[df["is_imputed"]] = "imputed"
    overall_q[df["pv_w"].isna() | df["load_w"].isna()] = "missing"
    df["quality"] = overall_q

    df.attrs["duplicate_timestamps_dropped"] = dup_elec + dup_after_round

    # Drop intermediate helper columns before saving Parquet
    drop_cols = [c for c in ("timestamp_orig", "pv_w_obs", "load_w_obs") if c in df.columns]
    df_out = df.drop(columns=drop_cols)
    df_out.attrs["duplicate_timestamps_dropped"] = dup_elec + dup_after_round

    out_parquet = proc_dir / f"{cfg['dataset_name']}_minute.parquet"
    df_out.to_parquet(out_parquet, index=False, compression="snappy")

    audit = audit_dataframe(df_out, scale_factor=scale, raw_cols=True)
    audit["imputation_comparison_train"] = imp_cmp
    audit["column_mapping"] = {
        "timestamp_source": ts_col,
        "pv_source": f"{pv_source.name}:{pv_col}",
        "pv_unit_metadata": pv_unit,
        "pv_sign_flipped": pv_sign_flipped,
        "load_source": f"{elec_path.name}:{load_col}",
        "load_unit_metadata": load_unit,
        "irradiance_source": irrad_col,
        "ambient_temp_source": temp_col,
        "wind_speed_source": wind_col,
    }

    split_summary = {}
    for sp in ("train", "calibration", "validation", "locked_test"):
        sub = df_out.loc[df_out["split"] == sp]
        split_summary[sp] = {
            "row_count": int(len(sub)),
            "start_utc": str(sub["timestamp_utc"].min()) if len(sub) else None,
            "end_utc": str(sub["timestamp_utc"].max()) if len(sub) else None,
            "valid_both_pct": round(
                100.0 * float((sub["pv_observed"] & sub["load_observed"]).mean()), 2
            )
            if len(sub)
            else 0.0,
        }

    manifest = {
        "dataset_name": cfg["dataset_name"],
        "source_url": cfg["source_url"],
        "s3_base_url": cfg["s3_base_url"],
        "prepared_utc": datetime.now(timezone.utc).isoformat(),
        "processed_path": str(out_parquet).replace("\\", "/"),
        "processed_sha256": sha256_file(out_parquet),
        "raw_manifest": cfg["manifest_path"],
        "scale_factor": scale,
        "scale_rationale": cfg.get("scale_rationale", ""),
        "step_seconds": int(cfg.get("step_seconds", 60)),
        "source_timezone": cfg.get("source_timezone", "America/New_York"),
        "imputation_policy": cfg.get("imputation", {}),
        "column_mapping": audit["column_mapping"],
        "splits": split_summary,
        "external_validity_note": (
            "NIST NZERTF is a single residential test facility in Gaithersburg, Maryland (USA), "
            "with temperate climate and simulated occupant loads. It is NOT directly representative "
            "of an Indian campus or commercial microgrid without local validation."
        ),
    }

    (proc_dir / "audit_report.json").write_text(json.dumps(audit, indent=2), encoding="utf-8")
    (proc_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(
        f"[prepare] Saved {out_parquet} ({len(df_out):,} rows, "
        f"sha256={manifest['processed_sha256'][:12]}...)",
        flush=True,
    )
    return {"manifest": manifest, "audit": audit}


def save_offline_fixture(
    dest_path: str | Path = "tests/fixtures/sample_minute.csv", days: int = 3
) -> Path:
    """Create a small deterministic synthetic offline fixture for CI and unit/integration tests."""
    df, _ = generate_scenario("clear_solar", duration_steps=days * 1440, seed=7)
    df["pv_w_raw"] = df["pv_w"]
    df["load_w_raw"] = df["load_w"]
    df["pv_observed"] = True
    df["load_observed"] = True
    df["is_imputed"] = False
    n = len(df)
    splits = np.full(n, "locked_test", dtype=object)
    splits[: int(n * 0.55)] = "train"
    splits[int(n * 0.55) : int(n * 0.70)] = "calibration"
    splits[int(n * 0.70) : int(n * 0.85)] = "validation"
    df["split"] = splits
    out = Path(dest_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    df[
        [
            "timestamp_utc",
            "pv_w",
            "load_w",
            "pv_w_raw",
            "load_w_raw",
            "pv_observed",
            "load_observed",
            "is_imputed",
            "quality",
            "split",
        ]
    ].to_csv(out, index=False)
    return out
