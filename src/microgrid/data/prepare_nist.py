"""Verified multi-subsystem NIST NZERTF Year 2 minute-level data preparation pipeline.

Uses actual Metadata-minute.csv definitions across Elec, PV, HVAC, SHW, and OutEnv CSVs:
  - PV (W): PV_Watts3PhTotalW3PhT1 + PV_Watts3PhTotalW3PhT2 (cross-checked vs shunts & panel PV legs)
  - Load (W): Sum of non-PV, non-Instr Elec_Power* circuits + HVAC_HeatPumpIndoorUnitPower +
              HVAC_HeatPumpOutdoorUnitPower + HVAC_DehumidifierPower
  - Weather: OutEnv_OutdoorAmbTemp (degC), OutEnv_RooftopWindSpeed (m/s), SHW_PSPSHW (W/m^2)
  - Raw unscaled physical columns are preserved alongside uniformly scaled simulation columns.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from microgrid.config import sha256_file
from microgrid.data.prepare import (
    _assign_chronological_splits,
    _compare_imputation_policies,
    _read_csv_header,
    audit_dataframe,
)


def prepare_nist_nzertf_y2_full(
    *,
    raw_dir: str | Path = "data/raw/nist_nzertf_y2",
    processed_dir: str | Path = "data/processed",
    scale_factor: float = 0.04,
    max_gap_minutes: int = 3,
) -> dict[str, Any]:
    raw = Path(raw_dir)
    proc = Path(processed_dir)
    proc.mkdir(parents=True, exist_ok=True)

    meta_df = pd.read_csv(raw / "Metadata-minute.csv", encoding="utf-8", low_memory=False)
    name_col = meta_df.columns[0]
    meta_df[name_col] = meta_df[name_col].astype(str).str.strip()
    meta_df["Subsystem_clean"] = meta_df["Subsystem"].astype(str).str.strip().str.lower()
    meta_df["Units_clean"] = meta_df["Units"].astype(str).str.strip()
    subsys_map = dict(zip(meta_df[name_col], meta_df["Subsystem_clean"], strict=False))
    unit_map = dict(zip(meta_df[name_col], meta_df["Units_clean"], strict=False))

    elec_header = _read_csv_header(raw / "Elec-minute.csv")
    elec_power_all = [c for c in elec_header if c.startswith("Elec_Power")]
    excluded_pv_legs = [c for c in elec_power_all if "powerpv" in c.lower()]
    excluded_instr = [
        c
        for c in elec_power_all
        if c not in excluded_pv_legs
        and (
            subsys_map.get(c, "") == "instr"
            or "plugsinst" in c.lower()
            or "instrumentation" in c.lower()
        )
    ]
    included_elec_load_cols = [
        c for c in elec_power_all if c not in excluded_pv_legs and c not in excluded_instr
    ]
    print(
        f"[nist-y2] Elec_Power channels: total={len(elec_power_all)}, "
        f"included_load={len(included_elec_load_cols)}, excluded_pv_legs={excluded_pv_legs}, "
        f"excluded_instr={len(excluded_instr)}",
        flush=True,
    )

    # Load Elec-minute.csv in memory-safe float32
    print("[nist-y2] Reading Elec-minute.csv (selected power columns only)...", flush=True)
    elec_use = ["Timestamp"] + included_elec_load_cols + excluded_pv_legs
    elec_df = pd.read_csv(
        raw / "Elec-minute.csv",
        usecols=elec_use,
        na_values=["NA", "NaN", "null", ""],
        low_memory=False,
    )
    elec_df["timestamp_utc"] = pd.to_datetime(elec_df["Timestamp"], utc=True, errors="coerce")
    orig_rows = int(len(elec_df))
    elec_df = elec_df.dropna(subset=["timestamp_utc"])
    dup_elec = int(elec_df.duplicated(subset=["timestamp_utc"]).sum())
    elec_df = elec_df.drop_duplicates(subset=["timestamp_utc"], keep="first")

    # Compute panel load sum; preserve NaN when ALL channels missing or >20% missing in a row
    load_block = (
        elec_df[included_elec_load_cols].apply(pd.to_numeric, errors="coerce").astype("float32")
    )
    # Flag implausible per-circuit spikes/negatives (< -50 W or > 15000 W)
    load_block = load_block.where((load_block >= -50.0) & (load_block <= 15000.0), np.nan)
    # Clamp tiny meter standby noise [-50, 0) -> 0
    load_block = load_block.clip(lower=0.0)
    valid_frac_elec = load_block.notna().mean(axis=1)
    panel_load_w = (
        load_block.sum(axis=1, min_count=1).where(valid_frac_elec >= 0.80, np.nan).astype("float32")
    )

    panel_pv_legs = (
        elec_df[excluded_pv_legs]
        .apply(pd.to_numeric, errors="coerce")
        .sum(axis=1, min_count=len(excluded_pv_legs))
        if len(excluded_pv_legs) == 2
        else pd.Series(np.nan, index=elec_df.index)
    ).astype("float32")

    out_elec = pd.DataFrame(
        {
            "timestamp_utc": elec_df["timestamp_utc"].dt.round("min"),
            "load_panel_w": panel_load_w,
            "pv_panel_legs_w": panel_pv_legs,
        }
    ).drop_duplicates(subset=["timestamp_utc"], keep="first")
    del elec_df, load_block

    # Load PV-minute.csv
    print("[nist-y2] Reading PV-minute.csv...", flush=True)
    pv_cols = [
        "Timestamp",
        "PV_Watts3PhTotalW3PhT1",
        "PV_Watts3PhTotalW3PhT2",
        "PV_PVSystem1ACPowerOSPACPV1OS",
        "PV_PVSystem2ACPowerOSPACPV2OS",
        "PV_PVBacksideTemp2",
    ]
    pv_df = pd.read_csv(
        raw / "PV-minute.csv",
        usecols=pv_cols,
        na_values=["NA", "NaN", "null", ""],
        low_memory=False,
    )
    pv_df["timestamp_utc"] = pd.to_datetime(pv_df["Timestamp"], utc=True, errors="coerce").dt.round(
        "min"
    )
    pv_df = pv_df.dropna(subset=["timestamp_utc"]).drop_duplicates(
        subset=["timestamp_utc"], keep="first"
    )

    w1 = pd.to_numeric(pv_df["PV_Watts3PhTotalW3PhT1"], errors="coerce")
    w2 = pd.to_numeric(pv_df["PV_Watts3PhTotalW3PhT2"], errors="coerce")
    s1 = pd.to_numeric(pv_df["PV_PVSystem1ACPowerOSPACPV1OS"], errors="coerce")
    s2 = pd.to_numeric(pv_df["PV_PVSystem2ACPowerOSPACPV2OS"], errors="coerce")
    pv_inv_raw = (w1 + w2).astype("float32")
    pv_shunt_raw = (s1 + s2).astype("float32")
    out_pv = pd.DataFrame(
        {
            "timestamp_utc": pv_df["timestamp_utc"],
            "pv_inv_raw_w": pv_inv_raw,
            "pv_shunt_raw_w": pv_shunt_raw,
            "pv_module_temp_c": pd.to_numeric(pv_df["PV_PVBacksideTemp2"], errors="coerce").astype(
                "float32"
            ),
        }
    )
    del pv_df

    # Load HVAC-minute.csv
    print("[nist-y2] Reading HVAC-minute.csv...", flush=True)
    hvac_cols = [
        "Timestamp",
        "HVAC_HeatPumpIndoorUnitPower",
        "HVAC_HeatPumpOutdoorUnitPower",
        "HVAC_DehumidifierPower",
    ]
    hvac_df = pd.read_csv(
        raw / "HVAC-minute.csv",
        usecols=hvac_cols,
        na_values=["NA", "NaN", "null", ""],
        low_memory=False,
    )
    hvac_df["timestamp_utc"] = pd.to_datetime(
        hvac_df["Timestamp"], utc=True, errors="coerce"
    ).dt.round("min")
    hvac_df = hvac_df.dropna(subset=["timestamp_utc"]).drop_duplicates(
        subset=["timestamp_utc"], keep="first"
    )
    hb = hvac_df[hvac_cols[1:]].apply(pd.to_numeric, errors="coerce")
    # Metadata shows glitch values like -17087 W on indoor unit; filter physical bounds strictly!
    hb = hb.where((hb >= -100.0) & (hb <= 15000.0), np.nan).clip(lower=0.0)
    hvac_sum = hb.sum(axis=1, min_count=len(hvac_cols[1:])).astype("float32")
    out_hvac = pd.DataFrame({"timestamp_utc": hvac_df["timestamp_utc"], "load_hvac_w": hvac_sum})
    del hvac_df, hb

    # Load OutEnv-minute.csv
    print("[nist-y2] Reading OutEnv-minute.csv...", flush=True)
    oe_cols = ["Timestamp", "OutEnv_OutdoorAmbTemp", "OutEnv_RooftopWindSpeed"]
    oe_df = pd.read_csv(
        raw / "OutEnv-minute.csv",
        usecols=oe_cols,
        na_values=["NA", "NaN", "null", ""],
        low_memory=False,
    )
    oe_df["timestamp_utc"] = pd.to_datetime(oe_df["Timestamp"], utc=True, errors="coerce").dt.round(
        "min"
    )
    oe_df = oe_df.dropna(subset=["timestamp_utc"]).drop_duplicates(
        subset=["timestamp_utc"], keep="first"
    )
    out_oe = pd.DataFrame(
        {
            "timestamp_utc": oe_df["timestamp_utc"],
            "ambient_temp_c": pd.to_numeric(oe_df["OutEnv_OutdoorAmbTemp"], errors="coerce").astype(
                "float32"
            ),
            "wind_speed_ms": pd.to_numeric(oe_df["OutEnv_RooftopWindSpeed"], errors="coerce")
            .clip(lower=0.0)
            .astype("float32"),
        }
    )
    del oe_df

    # Load SHW-minute.csv (broadband solar irradiance W/m^2)
    print("[nist-y2] Reading SHW-minute.csv (irradiance)...", flush=True)
    shw_df = pd.read_csv(
        raw / "SHW-minute.csv",
        usecols=["Timestamp", "SHW_PSPSHW"],
        na_values=["NA", "NaN", "null", ""],
        low_memory=False,
    )
    shw_df["timestamp_utc"] = pd.to_datetime(
        shw_df["Timestamp"], utc=True, errors="coerce"
    ).dt.round("min")
    shw_df = shw_df.dropna(subset=["timestamp_utc"]).drop_duplicates(
        subset=["timestamp_utc"], keep="first"
    )
    irr = pd.to_numeric(shw_df["SHW_PSPSHW"], errors="coerce")
    irr = irr.where((irr >= -10.0) & (irr <= 1500.0), np.nan).clip(lower=0.0)
    out_shw = pd.DataFrame(
        {"timestamp_utc": shw_df["timestamp_utc"], "irradiance_wm2": irr.astype("float32")}
    )
    del shw_df

    # Align onto strict continuous 1-minute UTC grid
    t_start = min(out_elec["timestamp_utc"].min(), out_pv["timestamp_utc"].min())
    t_end = max(out_elec["timestamp_utc"].max(), out_pv["timestamp_utc"].max())
    full_grid = pd.date_range(t_start, t_end, freq="1min", tz="UTC")
    df = pd.DataFrame({"timestamp_utc": full_grid})
    for sub in (out_elec, out_pv, out_hvac, out_oe, out_shw):
        df = df.merge(sub, on="timestamp_utc", how="left")

    # Cross-check redundant PV meters (inverters vs shunts vs panel legs)
    def _meter_agree(a: pd.Series, b: pd.Series) -> dict[str, Any]:
        ok = a.notna() & b.notna() & np.isfinite(a) & np.isfinite(b)
        if ok.sum() < 100:
            return {"n": int(ok.sum())}
        va = a[ok].clip(lower=0.0).to_numpy(dtype=float)
        vb = b[ok].clip(lower=0.0).to_numpy(dtype=float)
        return {
            "n": int(ok.sum()),
            "mae_w": round(float(np.mean(np.abs(va - vb))), 2),
            "rmse_w": round(float(np.sqrt(np.mean((va - vb) ** 2))), 2),
            "pearson_r": round(float(np.corrcoef(va, vb)[0, 1]), 6),
        }

    pv_crosscheck = {
        "inv_vs_shunt": _meter_agree(df["pv_inv_raw_w"], df["pv_shunt_raw_w"]),
        "inv_vs_panel_legs": _meter_agree(df["pv_inv_raw_w"], df["pv_panel_legs_w"]),
    }

    # Physical bounds & quality flags (no silent missing->0!)
    pv_raw_s = df["pv_inv_raw_w"].astype("float64")
    # Small inverter night standby draw (-150..0 W) clamped to 0 W and explicitly flagged
    pv_standby_cnt = int(((pv_raw_s < 0.0) & (pv_raw_s >= -150.0)).sum())
    pv_invalid_cnt = int(((pv_raw_s < -150.0) | (pv_raw_s > 12000.0)).sum())
    pv_qual = np.full(len(df), "valid", dtype=object)
    pv_qual[pv_raw_s.isna()] = "missing"
    pv_qual[(pv_raw_s < -150.0) | (pv_raw_s > 12000.0)] = "invalid"
    pv_qual[(pv_raw_s < 0.0) & (pv_raw_s >= -150.0)] = "clamped_standby"

    pv_obs = np.where(
        pv_qual == "valid",
        pv_raw_s,
        np.where(pv_qual == "clamped_standby", 0.0, np.nan),
    )

    # Combine whole-building electrical load: panel circuits (non-PV, non-Instr) + HVAC
    hvac_ok = df["load_hvac_w"].notna()
    panel_ok = df["load_panel_w"].notna()
    load_obs = np.where(
        panel_ok & hvac_ok,
        df["load_panel_w"].to_numpy(dtype=np.float64)
        + df["load_hvac_w"].to_numpy(dtype=np.float64),
        np.nan,
    )
    load_obs = np.where((load_obs >= 0.0) & (load_obs <= 25000.0), load_obs, np.nan)
    load_qual = np.full(len(df), "valid", dtype=object)
    load_qual[pd.isna(load_obs)] = "missing"

    df["pv_w_obs"] = pv_obs
    df["load_w_obs"] = load_obs

    # Chronological 4-way split (60 / 15 / 10 / 15)
    splits_cfg = {
        "train_frac": 0.60,
        "calibration_frac": 0.15,
        "validation_frac": 0.10,
        "test_frac": 0.15,
    }
    df["split"] = _assign_chronological_splits(len(df), splits_cfg)

    train_sub = df.loc[df["split"] == "train"]
    imp_cmp = {
        "pv_w_obs": _compare_imputation_policies(train_sub, "pv_w_obs", max_gap=max_gap_minutes),
        "load_w_obs": _compare_imputation_policies(
            train_sub, "load_w_obs", max_gap=max_gap_minutes
        ),
    }

    # Short-gap linear interpolation ONLY for feature continuity (<= 3 min); preserve observed masks!
    pv_filled = df["pv_w_obs"].interpolate(
        method="linear", limit=max_gap_minutes, limit_area="inside"
    )
    load_filled = df["load_w_obs"].interpolate(
        method="linear", limit=max_gap_minutes, limit_area="inside"
    )
    pv_imp = df["pv_w_obs"].isna() & pv_filled.notna()
    load_imp = df["load_w_obs"].isna() & load_filled.notna()

    df["pv_w_raw"] = pv_filled.astype("float32")
    df["load_w_raw"] = load_filled.astype("float32")
    df["pv_observed"] = df["pv_w_obs"].notna()
    df["load_observed"] = df["load_w_obs"].notna()
    df["is_imputed"] = pv_imp | load_imp

    for wc in ("irradiance_wm2", "ambient_temp_c", "wind_speed_ms"):
        df[wc] = (
            df[wc]
            .interpolate(method="linear", limit=max_gap_minutes, limit_area="inside")
            .astype("float32")
        )

    # Apply uniform building-scale factor
    df["pv_w"] = (df["pv_w_raw"] * scale_factor).astype("float32")
    df["load_w"] = (df["load_w_raw"] * scale_factor).astype("float32")
    df["pv_quality"] = np.where(pv_imp, "imputed", pv_qual)
    df["load_quality"] = np.where(load_imp, "imputed", load_qual)

    overall_q = np.full(len(df), "valid", dtype=object)
    overall_q[df["is_imputed"]] = "imputed"
    overall_q[df["pv_w"].isna() | df["load_w"].isna()] = "missing"
    df["quality"] = overall_q

    keep_cols = [
        "timestamp_utc",
        "pv_w",
        "load_w",
        "pv_w_raw",
        "load_w_raw",
        "load_panel_w",
        "load_hvac_w",
        "irradiance_wm2",
        "ambient_temp_c",
        "wind_speed_ms",
        "pv_module_temp_c",
        "pv_observed",
        "load_observed",
        "is_imputed",
        "pv_quality",
        "load_quality",
        "quality",
        "split",
    ]
    out_df = df[keep_cols].copy()
    out_df.attrs["duplicate_timestamps_dropped"] = dup_elec

    out_parquet = proc / "nist_nzertf_y2_minute.parquet"
    out_df.to_parquet(out_parquet, index=False, compression="snappy")

    audit = audit_dataframe(out_df, scale_factor=scale_factor, raw_cols=True)
    audit["source_elec_rows"] = orig_rows
    audit["pv_standby_clamped_count"] = pv_standby_cnt
    audit["pv_invalid_count"] = pv_invalid_cnt
    audit["pv_meter_crosscheck"] = pv_crosscheck
    audit["imputation_comparison_train"] = imp_cmp

    # Detect contiguous missing gaps >= 60 min (documents acquisition outages accurately!)
    miss_both = ~(out_df["pv_observed"] & out_df["load_observed"])
    major_gaps: list[dict[str, Any]] = []
    i = 0
    arr_m = miss_both.to_numpy()
    ts_arr = out_df["timestamp_utc"].to_numpy()
    while i < len(arr_m):
        if arr_m[i]:
            s = i
            while i < len(arr_m) and arr_m[i]:
                i += 1
            dur = i - s
            if dur >= 60:
                major_gaps.append(
                    {
                        "start_utc": str(ts_arr[s]),
                        "end_utc": str(ts_arr[i - 1]),
                        "duration_minutes": int(dur),
                    }
                )
        else:
            i += 1
    audit["major_gaps_ge_60min"] = major_gaps[:25]
    audit["major_gaps_count_ge_60min"] = len(major_gaps)

    # Monthly completeness summary
    out_df["_month"] = out_df["timestamp_utc"].dt.to_period("M").astype(str)
    monthly = []
    for m_str, grp in out_df.groupby("_month"):
        monthly.append(
            {
                "month": m_str,
                "rows": int(len(grp)),
                "valid_both_pct": round(
                    100.0 * float((grp["pv_observed"] & grp["load_observed"]).mean()), 2
                ),
                "mean_pv_raw_w": round(float(grp["pv_w_raw"].mean()), 1)
                if grp["pv_w_raw"].notna().any()
                else None,
                "mean_load_raw_w": round(float(grp["load_w_raw"].mean()), 1)
                if grp["load_w_raw"].notna().any()
                else None,
            }
        )
    audit["monthly_summary"] = monthly

    split_summary = {}
    for sp in ("train", "calibration", "validation", "locked_test"):
        sub = out_df.loc[out_df["split"] == sp]
        split_summary[sp] = {
            "row_count": int(len(sub)),
            "start_utc": str(sub["timestamp_utc"].min()),
            "end_utc": str(sub["timestamp_utc"].max()),
            "valid_both_pct": round(
                100.0 * float((sub["pv_observed"] & sub["load_observed"]).mean()), 2
            ),
        }

    # Record exact SHA-256 of every raw file consumed
    raw_files_info = {}
    for fname in (
        "Metadata-minute.csv",
        "Elec-minute.csv",
        "PV-minute.csv",
        "HVAC-minute.csv",
        "SHW-minute.csv",
        "OutEnv-minute.csv",
    ):
        fp = raw / fname
        if fp.exists():
            raw_files_info[fname] = {
                "size_mb": round(fp.stat().st_size / (1024 * 1024), 2),
                "sha256": sha256_file(fp),
            }

    manifest = {
        "dataset_name": "nist_nzertf_year2",
        "portal_url": "https://pages.nist.gov/netzero/data.html",
        "s3_base_url": "https://s3.amazonaws.com/nist-netzero/2015-data-files",
        "license_terms": "U.S. Government public domain (NIST); citation requested.",
        "prepared_utc": datetime.now(timezone.utc).isoformat(),
        "processed_path": str(out_parquet).replace("\\", "/"),
        "processed_sha256": sha256_file(out_parquet),
        "raw_files": raw_files_info,
        "scale_factor": scale_factor,
        "scale_rationale": (
            f"Uniform scaling factor {scale_factor} preserves PV-to-load ratio while mapping "
            "NIST NZERTF ~10 kW PV array to the ~400 W / 500 Wh building-scale simulation rig. "
            "Unscaled physical values are preserved in pv_w_raw and load_w_raw."
        ),
        "step_seconds": 60,
        "source_timezone_note": "Raw timestamps include explicit UTC offsets (-05:00 EST / -04:00 EDT); converted directly to UTC without DST ambiguity.",
        "imputation_policy": {
            "policy": "short_gap_linear",
            "max_gap_minutes": max_gap_minutes,
            "targets_excluded_if_imputed": True,
        },
        "channels": {
            "pv_primary": ["PV_Watts3PhTotalW3PhT1", "PV_Watts3PhTotalW3PhT2"],
            "pv_units": [
                unit_map.get("PV_Watts3PhTotalW3PhT1", "W"),
                unit_map.get("PV_Watts3PhTotalW3PhT2", "W"),
            ],
            "load_hvac": [
                "HVAC_HeatPumpIndoorUnitPower",
                "HVAC_HeatPumpOutdoorUnitPower",
                "HVAC_DehumidifierPower",
            ],
            "load_elec_included_count": len(included_elec_load_cols),
            "load_elec_included": included_elec_load_cols,
            "load_elec_excluded_pv_legs": excluded_pv_legs,
            "load_elec_excluded_instr": excluded_instr,
            "weather": {
                "irradiance_wm2": "SHW_PSPSHW",
                "ambient_temp_c": "OutEnv_OutdoorAmbTemp",
                "wind_speed_ms": "OutEnv_RooftopWindSpeed",
            },
        },
        "splits": split_summary,
        "external_validity_note": (
            "NIST NZERTF is a single residential test house in Gaithersburg, Maryland (USA) "
            "with simulated four-person occupant loads and temperate climate (2015-02-01 to 2016-01-31). "
            "Results do NOT directly represent an Indian campus or tropical climate without local data validation."
        ),
    }

    (proc / "audit_report.json").write_text(json.dumps(audit, indent=2), encoding="utf-8")
    (proc / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(
        f"[nist-y2] DONE: {out_parquet} ({len(out_df):,} rows, sha256={manifest['processed_sha256'][:12]})",
        flush=True,
    )
    return {"manifest": manifest, "audit": audit}
