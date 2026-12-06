# Recording script · approximately 90 seconds

Start at http://127.0.0.1:5173. The default visual needs no Python service. This is a suggested narration, not a recording claim.

| Time | On screen | Narration |
| --- | --- | --- |
| 0–15 s | Orbit the default scene; point to radios, participant and wall. | “RF-FM explores Wi-Fi activity sensing when the room changes. The scene explains the setup; gesture playback is procedural, not a prediction.” |
| 15–25 s | Change gesture and room preset. | “A shared scene configuration makes placement editable. Optional Sionna traces static wall and floor paths; it excludes the person. The simulation does not feed the classifier.” |
| 25–45 s | Open Results and show the accuracy bars. | “Separately, we ran the public CSI-Bench supervised transformer baseline on Kaggle. These are saved run outputs. Standard-test accuracy is 85.2%, but cross-environment accuracy is 34.1% and cross-device is 31.1%.” |
| 45–60 s | Show the metrics table and new-environment confusion matrix. | “Walking is about half the data. All three transfer splits fall below always predicting walking. Macro-F1 makes class imbalance visible. Learning on the standard split has not solved transfer.” |
| 60–75 s | Show training curves and open evidence limits. | “We used one seed and 30 epochs for a bounded first experiment. Before interpreting this more strongly, I would audit the splits and align the checkpoint reports: the validation export and best-epoch summary differ.” |
| 75–90 s | Show the ordered next steps. | “The next milestone is a reproducible comparison against a simpler baseline, then one controlled transfer intervention. Live through-wall capture and deployment come after validation. The first MVP gives us a visual setup, a baseline, and a concrete reason for what to prioritize.” |

Use the original pitch's intended user in your opening. Acknowledge the collaborator's Kaggle contribution. Do not present the four animated gestures as the benchmark's five activity labels or describe supervised training as foundation-model pretraining.
