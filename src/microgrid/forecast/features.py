"""Leakage-safe feature engineering for minute-resolution PV, load, and net-demand forecasting.

Strict rule: Every feature at issue index t depends ONLY on observations at indices <= t.
Targets at issue index t are values at t + 1 ... t + horizon_steps.
Rows whose feature window or target window cross a chronological split boundary are excluded.
"""

from __future__ import annotations

import numpy as np
import pandas as pd


def get_feature_columns(
    *,
    lags_minutes: list[int],
    rolling_windows_minutes: list[int],
    include_cyclical_time: bool = True,
    include_weather_lags: bool = True,
    weather_lags_minutes: list[int] | None = None,
    available_columns: set[str] | None = None,
) -> list[str]:
    cols: list[str] = []
    for target in ("pv_w", "load_w"):
        cols.append(f"{target}_now")
        for lag in lags_minutes:
            cols.append(f"{target}_lag_{lag}")
        for win in rolling_windows_minutes:
            cols.append(f"{target}_rmean_{win}")
            cols.append(f"{target}_rstd_{win}")
    cols.append("net_demand_now")
    for lag in (1, 5, 15):
        if lag in lags_minutes:
            cols.append(f"net_demand_lag_{lag}")
    if include_cyclical_time:
        cols.extend(["tod_sin", "tod_cos", "dow_sin", "dow_cos", "doy_sin", "doy_cos"])
    if include_weather_lags and available_columns is not None:
        wlags = weather_lags_minutes or [1, 15]
        for wcol in ("irradiance_wm2", "ambient_temp_c", "wind_speed_ms"):
            if wcol in available_columns:
                cols.append(f"{wcol}_now")
                for lag in wlags:
                    cols.append(f"{wcol}_lag_{lag}")
    return cols


def build_feature_matrix(
    df: pd.DataFrame,
    *,
    lags_minutes: list[int] | None = None,
    rolling_windows_minutes: list[int] | None = None,
    include_cyclical_time: bool = True,
    include_weather_lags: bool = True,
    weather_lags_minutes: list[int] | None = None,
) -> tuple[pd.DataFrame, list[str]]:
    """Build strictly causal (past-only) feature DataFrame aligned to df's index."""
    lags = lags_minutes or [1, 2, 3, 5, 10, 15, 30, 60]
    wins = rolling_windows_minutes or [5, 15, 30, 60]
    wlags = weather_lags_minutes or [1, 15]

    pv = pd.to_numeric(df["pv_w"], errors="coerce").astype("float32")
    load = pd.to_numeric(df["load_w"], errors="coerce").astype("float32")
    net = (load - pv).astype("float32")

    feats: dict[str, pd.Series] = {
        "pv_w_now": pv,
        "load_w_now": load,
        "net_demand_now": net,
    }
    for lag in lags:
        feats[f"pv_w_lag_{lag}"] = pv.shift(lag)
        feats[f"load_w_lag_{lag}"] = load.shift(lag)
        if lag in (1, 5, 15):
            feats[f"net_demand_lag_{lag}"] = net.shift(lag)

    # Note: pandas .rolling(w) on row t includes rows [t-w+1 .. t] ONLY (strictly past/present, NO future).
    for win in wins:
        feats[f"pv_w_rmean_{win}"] = pv.rolling(win, min_periods=win).mean()
        feats[f"pv_w_rstd_{win}"] = pv.rolling(win, min_periods=win).std().fillna(0.0)
        feats[f"load_w_rmean_{win}"] = load.rolling(win, min_periods=win).mean()
        feats[f"load_w_rstd_{win}"] = load.rolling(win, min_periods=win).std().fillna(0.0)

    if include_cyclical_time:
        ts = pd.to_datetime(df["timestamp_utc"], utc=True)
        tod = (ts.dt.hour * 60.0 + ts.dt.minute) / 1440.0
        dow = ts.dt.dayofweek / 7.0
        doy = ts.dt.dayofyear / 365.25
        feats["tod_sin"] = np.sin(2.0 * np.pi * tod).astype("float32")
        feats["tod_cos"] = np.cos(2.0 * np.pi * tod).astype("float32")
        feats["dow_sin"] = np.sin(2.0 * np.pi * dow).astype("float32")
        feats["dow_cos"] = np.cos(2.0 * np.pi * dow).astype("float32")
        feats["doy_sin"] = np.sin(2.0 * np.pi * doy).astype("float32")
        feats["doy_cos"] = np.cos(2.0 * np.pi * doy).astype("float32")

    avail = set(df.columns)
    if include_weather_lags:
        for wcol in ("irradiance_wm2", "ambient_temp_c", "wind_speed_ms"):
            if wcol in avail:
                ws = pd.to_numeric(df[wcol], errors="coerce").astype("float32")
                feats[f"{wcol}_now"] = ws
                for lag in wlags:
                    feats[f"{wcol}_lag_{lag}"] = ws.shift(lag)

    feat_df = pd.DataFrame(feats, index=df.index)
    feat_cols = get_feature_columns(
        lags_minutes=lags,
        rolling_windows_minutes=wins,
        include_cyclical_time=include_cyclical_time,
        include_weather_lags=include_weather_lags,
        weather_lags_minutes=wlags,
        available_columns=avail,
    )
    # Keep deterministic column ordering
    feat_cols = [c for c in feat_cols if c in feat_df.columns]
    return feat_df[feat_cols], feat_cols


def build_supervised_dataset(
    df: pd.DataFrame,
    target_col: str,
    *,
    horizon_steps: int = 15,
    lags_minutes: list[int] | None = None,
    rolling_windows_minutes: list[int] | None = None,
    include_cyclical_time: bool = True,
    include_weather_lags: bool = True,
    weather_lags_minutes: list[int] | None = None,
    require_observed_targets: bool = True,
) -> tuple[pd.DataFrame, np.ndarray, np.ndarray, pd.Series, pd.Series, list[str]]:
    """Build supervised (X, Y, valid_mask, splits, issue_timestamps, feature_names).

    Crucially, marks rows invalid if:
      - Any feature is non-finite.
      - Any target in t+1..t+h is non-finite (or imputed if require_observed_targets=True).
      - The feature max lookback OR target max horizon crosses a chronological split boundary!
    """
    lags = lags_minutes or [1, 2, 3, 5, 10, 15, 30, 60]
    wins = rolling_windows_minutes or [5, 15, 30, 60]
    max_lookback = max(max(lags), max(wins))

    feat_df, feat_cols = build_feature_matrix(
        df,
        lags_minutes=lags,
        rolling_windows_minutes=wins,
        include_cyclical_time=include_cyclical_time,
        include_weather_lags=include_weather_lags,
        weather_lags_minutes=weather_lags_minutes,
    )

    if target_col == "net_demand_w":
        y_src = (
            pd.to_numeric(df["load_w"], errors="coerce")
            - pd.to_numeric(df["pv_w"], errors="coerce")
        ).to_numpy(dtype=np.float32)
        obs_mask = (
            (df["pv_observed"].to_numpy(dtype=bool) & df["load_observed"].to_numpy(dtype=bool))
            if ("pv_observed" in df.columns and "load_observed" in df.columns)
            else np.isfinite(y_src)
        )
    else:
        y_src = pd.to_numeric(df[target_col], errors="coerce").to_numpy(dtype=np.float32)
        obs_col = "pv_observed" if "pv" in target_col else "load_observed"
        obs_mask = df[obs_col].to_numpy(dtype=bool) if obs_col in df.columns else np.isfinite(y_src)

    n = len(df)
    y_mat = np.full((n, horizon_steps), np.nan, dtype=np.float32)
    y_obs_ok = np.ones(n, dtype=bool)
    for h in range(1, horizon_steps + 1):
        y_mat[: n - h, h - 1] = y_src[h:]
        if require_observed_targets:
            obs_h = np.zeros(n, dtype=bool)
            obs_h[: n - h] = obs_mask[h:]
            y_obs_ok &= obs_h

    # Ensure strictly no cross-split leakage on both lookback and target horizon
    splits = (
        df["split"].astype(str) if "split" in df.columns else pd.Series(["all"] * n, index=df.index)
    )
    split_arr = splits.to_numpy()
    no_cross = np.ones(n, dtype=bool)
    no_cross[:max_lookback] = False
    no_cross[n - horizon_steps :] = False
    # Check start of lookback and end of horizon share same split label
    for i in range(max_lookback, n - horizon_steps):
        sp = split_arr[i]
        if split_arr[i - max_lookback] != sp or split_arr[i + horizon_steps] != sp:
            no_cross[i] = False

    x_ok = np.all(np.isfinite(feat_df.to_numpy(dtype=np.float32)), axis=1)
    y_ok = np.all(np.isfinite(y_mat), axis=1)
    valid_mask = x_ok & y_ok & y_obs_ok & no_cross

    ts = pd.to_datetime(df["timestamp_utc"], utc=True)
    return feat_df, y_mat, valid_mask, splits, ts, feat_cols
