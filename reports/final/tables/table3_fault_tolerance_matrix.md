**Fault-injection detection and recovery evaluation (labels withheld from detector).**

| RunOrDetector | ChecksOn | Recall | FAR | Precision | MeanRecoverySteps |
|---|---|---|---|---|---|
| fault_fault_missing_pv_chkON | True | 1.0 | 0.0 | 1.0 | 0.0 |
| fault_fault_missing_pv_chkOFF | False | 0.0 | 0.0 | None | 0.0 |
| fault_fault_bias_stuck_stale_chkON | True | 0.7805 | 0.0 | 1.0 | 0.0 |
| fault_fault_bias_stuck_stale_chkOFF | False | 0.0 | 0.0 | None | 0.0 |
| fault_genuine_cloud_vs_fault_chkON | True | None | 0.0 | None | None |
| fault_genuine_cloud_vs_fault_chkOFF | False | None | 0.0 | None | None |
| IsolationForest_ablation | N/A | 0.0 | 0.0528 | 0.0 | 0.0 |
