**Paired 14-day locked-test controller comparison (500 Wh, +/-400 W, 100 W/min ramp assumption).**

| Controller | Days | CumRampExc(W) | Viol/day | WorstRamp(W) | Throughput(Wh) | TermDeltaE(Wh) | Latency(ms) |
|---|---|---|---|---|---|---|---|
| no_battery | 14 | 1034.47 ± 1158.78 | 14.21 | 191.77 | 0.0 | 0.0 | 0.063 |
| reactive_ramp | 14 | 0.0 ± 0.0 | 0.0 | 94.15 | 15.09 | -1.94 | 0.067 |
| fixed_reserve | 14 | 0.0 ± 0.0 | 0.0 | 94.15 | 15.09 | -1.94 | 0.074 |
| forecast_aware | 14 | 0.1 ± 0.11 | 15.93 | 94.16 | 22.63 | -0.01 | 1.072 |
| adaptive_reserve | 14 | 0.0 ± 0.0 | 0.0 | 72.2 | 248.61 | -67.72 | 0.823 |
