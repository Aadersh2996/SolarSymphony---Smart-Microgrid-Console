"""SolarSymphony CLI entry point (`python -m microgrid.cli ...`)."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from microgrid.config import get_runtime_versions, load_yaml
from microgrid.contracts import RunCreateRequest


def _cmd_hardware(_args: argparse.Namespace) -> int:
    import platform
    import shutil

    info: dict[str, object] = {
        "runtime": get_runtime_versions(),
        "disk_d_free_gb": round(shutil.disk_usage("D:/").free / (1024**3), 2)
        if Path("D:/").exists()
        else None,
    }
    try:
        import torch

        cuda_ok = torch.cuda.is_available()
        info["torch_version"] = torch.__version__
        info["cuda_available"] = cuda_ok
        info["cuda_version"] = torch.version.cuda
        if cuda_ok:
            props = torch.cuda.get_device_properties(0)
            info["gpu_name"] = props.name
            info["gpu_total_memory_gb"] = round(props.total_memory / 1e9, 2)
            info["gpu_multi_processor_count"] = props.multi_processor_count
    except Exception as exc:
        info["torch_error"] = str(exc)
    info["platform"] = platform.platform()
    print(json.dumps(info, indent=2))
    return 0


def _cmd_data(args: argparse.Namespace) -> int:
    from microgrid.data import (
        download_nasa_power_context,
        download_nist_nzertf,
        inspect_raw_nist,
        prepare_nist_nzertf_y2_full,
    )

    if args.action == "download":
        manifest = download_nist_nzertf(args.config, force=args.force)
        print(json.dumps(manifest, indent=2))
        return 0
    if args.action == "download-weather":
        manifest = download_nasa_power_context(args.config, force=args.force)
        print(json.dumps(manifest, indent=2))
        return 0
    if args.action == "inspect":
        rep = inspect_raw_nist(args.config)
        print(
            json.dumps(
                {
                    "files": {
                        k: {
                            "exists": v.get("exists"),
                            "column_count": v.get("column_count"),
                            "size_mb": v.get("size_mb"),
                        }
                        for k, v in rep["files"].items()
                    },
                    "candidate_pv_columns": rep["candidate_pv_columns"][:20],
                    "candidate_load_columns": rep["candidate_load_columns"][:20],
                    "candidate_weather_columns": rep["candidate_weather_columns"][:20],
                    "report_saved": "data/manifests/nist_inspection.json",
                },
                indent=2,
            )
        )
        return 0
    if args.action == "prepare":
        res = prepare_nist_nzertf_y2_full()
        print(
            json.dumps(
                {
                    "manifest": res["manifest"],
                    "longest_gap_min": res["audit"]["longest_missing_gap_minutes"],
                },
                indent=2,
            )
        )
        return 0
    return 1


def _cmd_train(args: argparse.Namespace) -> int:
    from microgrid.forecast import train_forecast_suite

    res = train_forecast_suite(
        args.config,
        device_override=None if args.device == "config" else args.device,
        resume_override=True if args.resume else None,
        data_path_override=args.data,
    )
    print(json.dumps(res["selected_models"], indent=2))
    return 0


def _cmd_evaluate_forecast(args: argparse.Namespace) -> int:
    from microgrid.forecast import evaluate_all_models

    reg = evaluate_all_models(args.config)
    summary = {}
    for target, tinfo in reg.get("targets", {}).items():
        summary[target] = {
            mn: {
                "overall": mdata["locked_test" if args.split == "test" else "validation"][
                    "overall_1_to_15"
                ],
                "by_horizon": mdata["locked_test" if args.split == "test" else "validation"][
                    "by_horizon"
                ],
            }
            for mn, mdata in tinfo["models"].items()
        }
    print(json.dumps(summary, indent=2))
    return 0


def _cmd_replay(args: argparse.Namespace) -> int:
    from microgrid.experiments import RunStore, execute_simulation_run

    cfg = load_yaml(args.config)
    req = RunCreateRequest(
        run_id=args.run_id or cfg.get("run_id"),
        mode=cfg.get("mode", "replay"),
        controller=cfg.get("controller", "adaptive_reserve"),
        agent_mode=cfg.get("agent_mode", "coordinated"),
        scenario_name=cfg.get("scenario_name"),
        split=cfg.get("split", "locked_test"),
        start_offset_steps=int(cfg.get("start_offset_steps", 0)),
        duration_steps=int(cfg.get("duration_steps", 1440)),
        seed=int(cfg.get("seed", 42)),
    )
    res = execute_simulation_run(
        req,
        plant_cfg_path=cfg.get("plant_config", "configs/plant.yaml"),
        control_cfg_path=cfg.get("control_config", "configs/control.yaml"),
        output_root=cfg.get("output_dir", "reports/runs"),
        store=RunStore(),
        overwrite=args.overwrite,
    )
    print(
        json.dumps(
            {"run_id": res["run_id"], "output_dir": res["output_dir"], "metrics": res["metrics"]},
            indent=2,
        )
    )
    return 0


def _cmd_compare(args: argparse.Namespace) -> int:
    from microgrid.experiments import run_experiment_suite

    suite = run_experiment_suite(args.config)
    print(
        json.dumps(
            {
                "historical_summary": suite.get("historical_daily_comparison", {}).get(
                    "summary_by_controller"
                ),
                "output": "experiments/manifests/experiment_suite_summary.json",
            },
            indent=2,
        )
    )
    return 0


def _cmd_validate(args: argparse.Namespace) -> int:
    from microgrid.experiments.validation import run_conference_validation

    res = run_conference_validation(
        output_dir=args.output,
        figures_dir=args.figures,
        eval_days=args.days,
        primary_ramp_w_per_min=args.ramp_limit,
        matched_budget_wh=args.budget_wh,
    )
    print(
        json.dumps(
            {
                "elapsed_seconds": res["elapsed_seconds"],
                "summary_by_controller": res["summary_by_controller"],
                "decision_matrix": res["decision_matrix"],
                "figures": res["figures"],
                "output": str(Path(args.output) / "validation_summary.json"),
            },
            indent=2,
        )
    )
    return 0


def _cmd_report(args: argparse.Namespace) -> int:
    from microgrid.reporting.docx_report import generate_academic_docx
    from microgrid.reporting.figures import generate_all_figures
    from microgrid.reporting.publication_bundle import generate_publication_bundle
    from microgrid.reporting.validation_addendum import generate_validation_addendum_docx

    figs = generate_all_figures()
    pub = generate_publication_bundle()
    out_docx = generate_academic_docx(output_path=args.output)
    addendum_path: str | None = None
    if Path("experiments/validation/validation_summary.json").exists():
        addendum_path = str(generate_validation_addendum_docx())
    print(
        json.dumps(
            {
                "base_figures": len(figs),
                "pub_patent_figures": len(pub["figures"]),
                "tables_exported": len(pub["tables"]),
                "docx_path": str(out_docx),
                "validation_addendum_path": addendum_path,
            },
            indent=2,
        )
    )
    return 0


def _cmd_serve(args: argparse.Namespace) -> int:
    import uvicorn

    uvicorn.run("microgrid.api.app:app", host=args.host, port=args.port, reload=False)
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="microgrid.cli", description="SolarSymphony CLI")
    sub = p.add_subparsers(dest="command", required=True)

    sp_hw = sub.add_parser("hardware", help="Inspect CPU/RAM/GPU/CUDA runtime.")
    sp_hw.set_defaults(func=_cmd_hardware)

    sp_d = sub.add_parser("data", help="Dataset download, inspect, and prepare commands.")
    sp_d.add_argument("action", choices=["download", "download-weather", "inspect", "prepare"])
    sp_d.add_argument("--config", default="configs/data.yaml")
    sp_d.add_argument("--force", action="store_true")
    sp_d.set_defaults(func=_cmd_data)

    sp_t = sub.add_parser(
        "train", help="Train forecasting model ladder with uncertainty calibration."
    )
    sp_t.add_argument("--config", default="configs/forecast.yaml")
    sp_t.add_argument("--device", default="auto", choices=["auto", "cuda", "cpu", "config"])
    sp_t.add_argument("--resume", action="store_true")
    sp_t.add_argument("--data", default=None)
    sp_t.set_defaults(func=_cmd_train)

    sp_ev = sub.add_parser(
        "evaluate-forecast", help="Display saved validation or locked-test forecast metrics."
    )
    sp_ev.add_argument("--config", default="configs/forecast.yaml")
    sp_ev.add_argument("--split", default="test", choices=["validation", "test"])
    sp_ev.set_defaults(func=_cmd_evaluate_forecast)

    sp_r = sub.add_parser("replay", help="Run a deterministic simulation/replay from YAML config.")
    sp_r.add_argument("--config", default="configs/run.yaml")
    sp_r.add_argument("--run-id", default=None)
    sp_r.add_argument("--overwrite", action="store_true")
    sp_r.set_defaults(func=_cmd_replay)

    sp_c = sub.add_parser("compare", help="Run full locked comparison & ablation experiment suite.")
    sp_c.add_argument("--config", default="configs/scenarios.yaml")
    sp_c.set_defaults(func=_cmd_compare)

    sp_v = sub.add_parser(
        "validate",
        help="Run conference validation harness (matched budget, CVaR scenario_risk, ablations & figures).",
    )
    sp_v.add_argument("--output", default="experiments/validation")
    sp_v.add_argument("--figures", default="reports/validation/figures")
    sp_v.add_argument("--days", type=int, default=14)
    sp_v.add_argument("--ramp-limit", type=float, default=50.0)
    sp_v.add_argument("--budget-wh", type=float, default=150.0)
    sp_v.set_defaults(func=_cmd_validate)

    sp_rep = sub.add_parser("report", help="Generate publication figures and academic DOCX report.")
    sp_rep.add_argument("--run", default=None)
    sp_rep.add_argument("--output", default="reports/final/SolarSymphony_Academic_Report.docx")
    sp_rep.set_defaults(func=_cmd_report)

    sp_srv = sub.add_parser("serve", help="Start local FastAPI backend (127.0.0.1 by default).")
    sp_srv.add_argument("--host", default="127.0.0.1")
    sp_srv.add_argument("--port", type=int, default=8000)
    sp_srv.set_defaults(func=_cmd_serve)

    return p


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        return int(args.func(args))
    except Exception as exc:
        print(f"[error] {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
