# Asset Attribution

UI icons, charts, and 3D rendering use open-source libraries. Scientific figures are generated locally from public-domain NIST data and simulation outputs.

| Asset | Source | License | Path |
|-------|--------|---------|------|
| 3D Microgrid Scene | Built locally with Three.js / React Three Fiber / Drei | MIT | `frontend/src/scene/MicrogridScene3D.tsx` |
| 2D Schematic Fallback | Built locally with React / Lucide | MIT / ISC | `frontend/src/scene/MicrogridSchematic2D.tsx` |
| Icons & Web Charts | `lucide-react`, `recharts` | ISC, MIT | Frontend dependencies |
| Publication & Patent Figures (`fig01`–`fig19`) | Generated via Matplotlib from NIST NZERTF Y2 data, NASA POWER 2024, and saved simulation runs | MIT (data: NIST public domain) | `reports/figures/*.png` |
| Live Dashboard Screenshots (`01`–`12`) | Captured from the running local app (`127.0.0.1:5173`) | Project artifact | `reports/screenshots/*.jpg` |
| Day / Night Backgrounds | Cropped light and dark halves from project background artwork | Project asset | `frontend/public/bg-light.jpg`, `frontend/public/bg-dark.jpg` |
