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
| Scanned 1K HDRIs (`sky_day.hdr`, `sky_night.hdr`) | Poly Haven (`kloofendal_48d_partly_cloudy_puresky`, `moonless_golf`, `https://polyhaven.com/`) | CC0 1.0 (Public Domain) | `frontend/public/assets/hdr/*.hdr` (manifest: `manifest.json`) |
| Scanned 1K PBR Texture Sets (`grass`, `gravel`, `asphalt`, `concrete`, `wall`, `bark`, `rock`) | Poly Haven (`aerial_grass_rock`, `gravel_road`, `asphalt_02`, `concrete_floor_02`, `plastered_wall`, `bark_brown_02`, `rock_boulder_dry`) | CC0 1.0 (Public Domain) | `frontend/public/assets/pbr/*.jpg` (16.49 MB total w/ HDRIs) |
