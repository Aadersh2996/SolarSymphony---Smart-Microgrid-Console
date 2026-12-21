# Data Dictionary & Dataset Selection (`docs/DATA_DICTIONARY.md`)

**Prepared:** 2026-12-21 · **Primary Dataset Downloaded & Verified:** NIST NZERTF Year 2

## 1. Candidate Dataset Comparison Matrix

| Dataset | Official Portal / URL | Variables & Selected Channels | Sampling & Coverage | Context / Geography | Missingness & Known Issues | License / Access | Approx. Size | Role in SolarSymphony | Relevance / Limitations for Indian Campus |
|---------|----------------------|-------------------------------|---------------------|---------------------|----------------------------|------------------|--------------|----------------------|------------------------------------------|
| **NIST NZERTF Year 2** (`2015-data-files`) | `https://pages.nist.gov/netzero/data.html` | 49 non-PV, non-Instr breaker circuits (`Elec_Power*`), HVAC (`HVAC_HeatPumpIndoorUnitPower`, `HVAC_HeatPumpOutdoorUnitPower`, `HVAC_DehumidifierPower`), PV inverters (`PV_Watts3PhTotalW3PhT1+T2`), pyranometer (`SHW_PSPSHW`), outdoor temp (`OutEnv_OutdoorAmbTemp`), rooftop wind (`OutEnv_RooftopWindSpeed`). Cross-checked against shunt PV & panel PV legs. | **1-minute**, 2015-02-01 05:02Z → 2016-02-01 04:58Z (**525,597** rows) | Single Net-Zero residential test house, Gaithersburg, MD (USA), simulated 4-person occupant schedule | 1.005% PV missing, 1.709% Load missing; 7 gaps ≥60 min (longest: **4,323 min**, Oct 20–23, 2015); 148 negative inverter standby readings clamped to 0 W; metadata warns of extreme `-17,087 W` HVAC glitch (filtered) | U.S. Gov. Public Domain (NIST); citation requested (Fanney et al., 2015) | ~1.15 GiB raw (6 CSVs downloaded) | **Primary core** PV + whole-building load + weather 1-min forecasting & replay | **High limitation:** U.S. temperate residential house with emulated occupants differs significantly from an Indian campus/tropical microgrid; local validation required |
| **NREL PVDAQ (OEDI Data Lake)** | `https://data.openei.org/` (`pvdaq_access`; DOI `10.25984/1846021`) | Multi-site PV power, hardware metadata, varying irradiance/weather sensors | Typically **15-minute** (varies by site); multi-year | Diverse U.S. residential & commercial PV sites | Site-dependent gaps; legacy V3 REST API is **decommissioned** | Open public DOE/NREL data; attribution via DOI expected | Very large (multi-GB) | **Not downloaded** — documented candidate for optional PV-only cross-site validation | Lacks matched building electrical load and is primarily 15-min, unsuitable for core 1-min PV+load balancing |
| **Dingle Peninsula Residential Dataset (Ireland)** | *Scientific Data* (Avgoloupis et al., 2026; DOI `10.1038/s41597-026-07186-3`) | Residential PV, grid import/export, battery telemetry, heat pump, EV charging/journeys | **30-minute** intervals | Ambassador households, Dingle Peninsula, Ireland | Verify per-household gaps if downloaded | Reported CC BY 4.0 | Not downloaded | **Not downloaded** — supplementary conceptual context for EV/battery/tariff DR | Coarser 30-min intervals cannot train 1-min short-horizon models without distorting dynamics |
| **NASA POWER API (Bengaluru, India)** | `https://power.larc.nasa.gov/` | `ALLSKY_SFC_SW_DWN` (W/m²), `T2M` (°C), `WS10M` (m/s), `RH2M` (%) | **Hourly**, 2024-01-01 → 2024-12-31 | Gridded satellite/reanalysis (CERES/MERRA-2), `12.9716°N, 77.5946°E` | Gridded reanalysis model output (NOT local pyranometer sensor) | Open NASA Earth data; acknowledgment requested | Small JSON downloaded (`data/raw/nasa_power/`) | **Downloaded** external Indian irradiance context | Provides seasonal Indian solar context only; hourly gridded resolution must NOT be treated as 1-min local measurements |

## 2. Selection Rationale
NIST NZERTF Year 2 (`2015-data-files`) provides **true 1-minute resolution**, synchronized whole-building electrical loads, dual-inverter AC PV measurements cross-checked against redundant shunt sensors (Pearson `r = 0.999619`, MAE `31.86 W` on `10.28 kW` array), rooftop pyranometer irradiance, outdoor temperature, wind speed, explicit UTC offsets (`-05:00`/`-04:00`), and clear public-domain terms. It was selected as the single internally consistent primary dataset. Raw files remain untouched in `data/raw/nist_nzertf_y2/` (outside Git) with SHA-256 checksums recorded in `data/manifests/`.

## 3. Processed Dataset Schema (`data/processed/nist_nzertf_y2_minute.parquet`)

| Column | Units | Semantics |
|--------|-------|-----------|
| `timestamp_utc` | UTC ISO 8601 | Strict continuous 1-minute grid (`2015-02-01 05:02:00Z` → `2016-02-01 04:58:00Z`) |
| `pv_w_raw` | W | Unscaled AC PV power (`PV_Watts3PhTotalW3PhT1 + PV_Watts3PhTotalW3PhT2`), `max = 10,284.3 W` |
| `load_w_raw` | W | Unscaled whole-building electrical load (49 non-PV, non-Instr `Elec_Power*` + 3 HVAC power channels), `max = 14,367.0 W` |
| `pv_w`, `load_w` | W | Uniformly scaled (`× 0.04`) simulation-rig channels preserving PV-to-load ratio (`pv_max = 411.4 W`, `load_mean = 57.8 W`) |
| `load_panel_w`, `load_hvac_w` | W | Sub-components of `load_w_raw` |
| `irradiance_wm2` | W/m² | `SHW_PSPSHW` broadband solar irradiance in collector plane |
| `ambient_temp_c` | °C | `OutEnv_OutdoorAmbTemp` |
| `wind_speed_ms` | m/s | `OutEnv_RooftopWindSpeed` |
| `pv_module_temp_c` | °C | `PV_PVBacksideTemp2` |
| `pv_observed`, `load_observed` | bool | True iff raw physical reading valid (not missing/imputed/invalid) |
| `is_imputed` | bool | True iff short-gap linear interpolation (≤ 3 min) filled a missing feature row |
| `pv_quality`, `load_quality`, `quality` | str | `valid`, `clamped_standby`, `imputed`, `missing`, `invalid` |
| `split` | str | Chronological 4-way split: `train` (60%), `calibration` (15%), `validation` (10%), `locked_test` (15%) |

**Important channel exclusion notes:**
- `Elec_PowerPV1of2` and `Elec_PowerPV2of2` are **excluded** from building load (they measure PV inverter feed-in, NOT load).
- **21 instrumentation channels** (`Subsystem == Instr` / `PlugsInst*` / `Instrumentation`) are **excluded** from building load so DAQ equipment does not bias residential demand.
- **Imputation policy:** Masked training evaluation (`n=1,192` PV / `n=1,158` load) proved zero-filling creates severe error (`PV MAE 1,808.6 W` vs `149.9 W` linear; `Load MAE 1,542.4 W` vs `173.1 W` linear). Short-gap linear interpolation (`≤ 3 min`) is used strictly for past feature continuity; **imputed target rows are excluded from forecasting evaluation**.
- **Seasonal shift caveat:** `locked_test` spans winter (`2015-12-08` → `2016-02-01`) while `train` spans late winter through early autumn (`2015-02-01` → `2015-09-08`). Heating loads rise sharply in winter, so elevated winter load error is reported transparently.
