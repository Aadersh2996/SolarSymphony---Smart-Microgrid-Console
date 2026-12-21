# Research & Literature Log (`docs/RESEARCH_LOG.md`)

**Access Date:** 2026-12-21 (initial discovery) — additional peer-reviewed citations will be verified and appended before final DOCX generation.

## Dataset Sources Investigated
| Source | URL / Identifier | Findings & Verification Status |
|--------|------------------|-------------------------------|
| NIST NZERTF Data Portal | `https://pages.nist.gov/netzero/data.html` | Confirmed via search (2026-12-21). Minute-level measurements (~400 channels across subsystems). Year 2 covers 2015-02-01 to 2016-01-31 on `https://s3.amazonaws.com/nist-netzero/2015-data-files/` (`Elec-minute.csv`, `PV-minute.csv`, `OutEnv-minute.csv`, `Metadata-minute.csv`). Missing data marked `NA`. Public domain (U.S. Gov work; NIST requests citation). Will verify actual CSV headers, units, timezone, and gaps upon download. |
| NREL PVDAQ (OEDI Data Lake) | `https://data.openei.org/` / `pvdaq_access` | Legacy PVDAQ V3 REST API is decommissioned. Access is now via OEDI Data Lake CSV/Parquet (mostly 15-min intervals; DOI `10.25984/1846021` noted in search; verify exact metadata if used). PV-only — lacks matched building load for core experiments. |
| Dingle Peninsula Household Dataset | *Scientific Data* (Avgoloupis et al.) — verify exact year/DOI before citing | 30-minute residential PV, battery, grid import/export, heat pump, EV telemetry on Dingle Peninsula, Ireland. CC BY 4.0 license reported in search. Useful as supplementary demand-response/EV context only, not 1-minute ground truth. |
| NASA POWER API | `https://power.larc.nasa.gov/` | Hourly gridded solar irradiance (`ALLSKY_SFC_SW_DWN`) and meteorology from satellite/reanalysis (CERES/MERRA-2). Open/public domain with requested acknowledgment. Gridded model data — must NOT be represented as local pyranometer sensor measurements. |

## Technical Literature Verification Queue
To be populated with verified titles, authors, venues, years, DOIs/URLs for:
1. Short-term solar PV forecasting & persistence benchmarks (e.g., Yang et al., *Solar Energy*)
2. Conformal prediction / split-conformal & Conformalized Quantile Regression (Romano et al., NeurIPS 2019; Angelopoulos & Bates, 2021)
3. Proper scoring rules & probabilistic forecast evaluation (Gneiting & Raftery, JASA 2007)
4. Microgrid MPC / battery dispatch & energy management reviews
5. Demand response & residential load scheduling
6. Digital twin definition & validation taxonomy (Fuller et al., IEEE Access 2020 / Kritzinger et al., 2018)
7. Sensor fault detection in PV/microgrid systems
8. Time-series leakage & rolling-origin cross-validation (Bergmeir & Benítez, 2012)
9. UN Sustainable Development Goals (SDGs 7, 9, 11, 12, 13 official UN pages)
