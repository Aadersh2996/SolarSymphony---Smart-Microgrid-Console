**Paired 14-day locked-test controller comparison (500 Wh, +/-400 W, 100 W/min ramp assumption).**

| Controller | Days | CumRampExc(W) | Viol/day | WorstRamp(W) | Throughput(Wh) | TermDeltaE(Wh) | Latency(ms) |
|---|---|---|---|---|---|---|---|
| no_battery | 14 | 1034.47 ± 1158.78 | 14.21 | 191.78 | 0.0 | 0.0 | 0.063 |
| reactive_ramp | 14 | 0.0 ± 0.0 | 0.0 | 94.17 | 15.09 | -1.94 | 0.068 |
| fixed_reserve | 14 | 0.0 ± 0.0 | 0.0 | 94.17 | 15.09 | -1.94 | 0.076 |
| forecast_aware | 14 | 0.1 ± 0.11 | 16.29 | 94.18 | 22.63 | -0.01 | 1.098 |
| adaptive_reserve | 14 | 0.0 ± 0.0 | 0.0 | 66.53 | 240.69 | -7.71 | 0.827 |
