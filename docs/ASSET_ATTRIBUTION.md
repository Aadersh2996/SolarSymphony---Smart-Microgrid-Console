# Asset Attribution (`docs/ASSET_ATTRIBUTION.md`)

All visual assets in SolarSymphony are generated programmatically or supplied by permissively licensed open-source libraries — no stock photography or unlicensed third-party media are used.

| Asset / Component | Source | License | Local Path / Usage |
|-------------------|--------|---------|--------------------|
| 3D Microgrid Scene (geometry, shaders, particle conduits) | Authored locally for SolarSymphony using Three.js / React Three Fiber / Drei | MIT | `frontend/src/scene/MicrogridScene3D.tsx` |
| 2D Accessible Schematic | Authored locally for SolarSymphony (Lucide icons + JSX/CSS) | MIT / ISC (Lucide) | `frontend/src/scene/MicrogridSchematic2D.tsx` |
| UI Icons | `lucide-react` | ISC | Frontend navigation & KPI cards |
| Charts (Web) | `recharts` | MIT | Interactive dashboard charts |
| Scientific Figures (`fig01`–`fig11`) | Generated locally via Matplotlib from verified NIST NZERTF Year 2 data and actual simulator/experiment logs | MIT (data: NIST public domain) | `reports/figures/*.png` via `src/microgrid/reporting/figures.py` |
| Dashboard Screenshots | Captured directly from local running SolarSymphony web application (clearly labelled simulated/replay) | Project artifact | `reports/figures/fig12_*.png` |
| Website Dark & Light Backgrounds | Cropped top (night/dark) and bottom (day/light) halves of user-supplied `frontend/bg/file_00000000001482088bea71935e8bd33e.png` (chosen because it avoids baked-in fake metric cards present in the other 4 files) | User-supplied local artwork | `frontend/public/bg-dark.jpg`, `frontend/public/bg-light.jpg` |
| Supplied Source Specifications | User-provided project proposal, concept note, and implementation handbook | User-owned academic context | Workspace root (unmodified) |
