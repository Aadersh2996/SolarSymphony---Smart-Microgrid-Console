"""Repeatable dataset downloader with SHA-256 provenance manifests.

Downloads public datasets to `data/raw/` (ignored by Git) and records URL,
retrieval timestamp (UTC), byte size, and SHA-256 checksum in `data/manifests/`.
Also supports manual file placement when downloads cannot run automatically.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests

from microgrid.config import load_yaml, sha256_file


def _stream_download(url: str, dest: Path, timeout: int = 120, chunk_size: int = 1024 * 256) -> int:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    total = 0
    with requests.get(
        url, stream=True, timeout=timeout, headers={"User-Agent": "SolarSymphony/0.1"}
    ) as resp:
        resp.raise_for_status()
        with tmp.open("wb") as fh:
            for chunk in resp.iter_content(chunk_size=chunk_size):
                if chunk:
                    fh.write(chunk)
                    total += len(chunk)
    tmp.replace(dest)
    return total


def download_nist_nzertf(
    data_config_path: str | Path = "configs/data.yaml",
    *,
    force: bool = False,
    files_subset: list[str] | None = None,
) -> dict[str, Any]:
    """Download official NIST NZERTF minute-level CSVs and write provenance manifest."""
    cfg = load_yaml(data_config_path)
    base_url = cfg["s3_base_url"].rstrip("/")
    raw_dir = Path(cfg["raw_dir"])
    manifest_path = Path(cfg["manifest_path"])
    raw_dir.mkdir(parents=True, exist_ok=True)
    manifest_path.parent.mkdir(parents=True, exist_ok=True)

    file_map: dict[str, str] = cfg["files"]
    records: list[dict[str, Any]] = []

    for key, filename in file_map.items():
        if files_subset is not None and key not in files_subset and filename not in files_subset:
            continue
        url = f"{base_url}/{filename}"
        dest = raw_dir / filename
        if dest.exists() and dest.stat().st_size > 0 and not force:
            size_bytes = dest.stat().st_size
            status = "cached"
        else:
            print(f"[download] Fetching {url} -> {dest}", flush=True)
            size_bytes = _stream_download(url, dest)
            status = "downloaded"
        checksum = sha256_file(dest)
        rec = {
            "key": key,
            "filename": filename,
            "local_path": str(dest).replace("\\", "/"),
            "source_url": url,
            "status": status,
            "size_bytes": size_bytes,
            "sha256": checksum,
        }
        print(
            f"[download] {key}: {filename} ({size_bytes / (1024 * 1024):.2f} MiB) "
            f"[{status}] sha256={checksum[:12]}...",
            flush=True,
        )
        records.append(rec)

    manifest = {
        "dataset_name": cfg["dataset_name"],
        "portal_url": cfg["source_url"],
        "s3_base_url": base_url,
        "source_timezone": cfg.get("source_timezone", "America/New_York"),
        "license_terms": "U.S. Government public domain (NIST); citation requested.",
        "retrieved_utc": datetime.now(timezone.utc).isoformat(),
        "files": records,
    }
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


def download_nasa_power_context(
    data_config_path: str | Path = "configs/data.yaml",
    *,
    force: bool = False,
) -> dict[str, Any]:
    """Fetch hourly NASA POWER gridded satellite/reanalysis weather for external Indian context.

    Explicitly labelled as gridded model/reanalysis data (NOT local sensor readings).
    """
    cfg = load_yaml(data_config_path)
    np_cfg = cfg.get("nasa_power_context", {})
    lat = float(np_cfg.get("latitude", 12.9716))
    lon = float(np_cfg.get("longitude", 77.5946))
    start = str(np_cfg.get("start_date", "20240101"))
    end = str(np_cfg.get("end_date", "20241231"))
    params = str(np_cfg.get("parameters", "ALLSKY_SFC_SW_DWN,T2M,WS10M,RH2M"))
    loc_name = str(np_cfg.get("location_name", "Bengaluru_India"))

    url = (
        "https://power.larc.nasa.gov/api/temporal/hourly/point"
        f"?parameters={params}&community=RE&longitude={lon}&latitude={lat}"
        f"&start={start}&end={end}&format=JSON"
    )
    out_dir = Path("data/raw/nasa_power")
    out_dir.mkdir(parents=True, exist_ok=True)
    dest = out_dir / f"{loc_name}_{start}_{end}_hourly.json"
    if dest.exists() and dest.stat().st_size > 0 and not force:
        status = "cached"
    else:
        print(f"[download] Fetching NASA POWER context: {loc_name} ({lat}, {lon})", flush=True)
        _stream_download(url, dest, timeout=120)
        status = "downloaded"

    manifest = {
        "dataset_name": f"nasa_power_{loc_name}",
        "source_url": url,
        "portal_url": "https://power.larc.nasa.gov/",
        "data_nature": "Hourly gridded satellite/reanalysis model output (CERES/MERRA-2), NOT local pyranometer sensor.",
        "location_name": loc_name,
        "latitude": lat,
        "longitude": lon,
        "temporal_resolution": "hourly",
        "license_terms": "Public domain / open NASA Earth data; requested acknowledgment.",
        "retrieved_utc": datetime.now(timezone.utc).isoformat(),
        "status": status,
        "local_path": str(dest).replace("\\", "/"),
        "size_bytes": dest.stat().st_size,
        "sha256": sha256_file(dest),
    }
    mpath = Path("data/manifests") / f"nasa_power_{loc_name}_manifest.json"
    mpath.parent.mkdir(parents=True, exist_ok=True)
    mpath.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest
