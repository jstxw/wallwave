# RF-FM interview brief

## Are we on track?

Yes, as an exploratory MVP. The brief asks for engineering judgment, a narrow first implementation, visual evidence and a sensible next step. We have an interactive room visualization, an optional propagation simulator, and saved results from a collaborator's Kaggle activity-recognition experiment. The strongest submission ties these together around one question: **can a Wi-Fi activity classifier keep working when the environment changes?**

The first baseline learns on the standard split and struggles on the transfer splits. That is useful evidence for deciding the next experiment. A polished scene alone would not answer that question. The current pieces do not form an end-to-end sensing product, and there is no foundation-model pretraining experiment yet.

## What each piece does

1. **React / Three.js visual:** explains transmitter, receiver, wall and participant geometry. Gesture playback is procedural animation, not a prediction.
2. **Optional FastAPI / Sionna RT service:** computes static radio paths through simplified wall/floor geometry. The participant is excluded, so it does not generate human activity training signals.
3. **Kaggle notebook / CSI-Bench transformer:** classifies five activities from a public CSI dataset: jumping, running, seated breathing, walking and hand waving. Its inputs do not come from this scene. The notebook uses the upstream supervised runner with a 30-epoch budget and seed 42.
4. **Results tab:** displays the collaborator-provided run artifacts locally. No training server or checkpoint execution is required to review them.

CSI (channel state information) describes how the radio channel changes. Motion can change those patterns. The working hypothesis is that some patterns identify activity; the hard part is separating activity from room, hardware and person differences.

## What the saved experiment says

| Saved split | Accuracy | Macro-F1 | Always-walking accuracy | Samples |
| --- | ---: | ---: | ---: | ---: |
| Standard test | 85.2% | 78.6% | 51.9% | 4,602 |
| New environment | 34.1% | 21.4% | 51.3% | 6,650 |
| New device | 31.1% | 24.9% | 50.9% | 9,631 |
| New user | 47.4% | 30.4% | 50.5% | 12,109 |

The new-environment accuracy gap is 51.1 percentage points. All transfer splits fall below an always-walking baseline derived from their class counts. This suggests substantial transfer difficulty in this run, subject to checking the evaluation pipeline. It does not prove which technical cause dominates or that pretraining will fix it.

Macro-F1 gives every class equal weight. Accuracy is heavily affected by walking, which is about half the data. The original JSON's `f1_score` matches **weighted F1**, not macro-F1; the app reads macro-F1 from the classification reports.

## Why these choices are reasonable for an MVP

| Choice | Reason | Tradeoff |
| --- | --- | --- |
| Existing CSI-Bench data and runner | Gets a supervised baseline and transfer reports without collecting hardware data or building a training framework | Public benchmark conditions may differ from the intended deployment; inspect splits and preprocessing before stronger claims |
| Supervised transformer | Reuses the available temporal-sequence baseline with a bounded run | No evidence it beats a small CNN or simpler features; no model-size or latency comparison yet |
| React + React Three Fiber / Three.js + Drei | Makes placement, geometry and room changes interactive using an existing browser scene | More frontend complexity and bundle size than a simple chart app; useful because the spatial visual already exists |
| Static JSON and PNG result artifacts | Makes review reliable without GPU, database or authentication | Offline evidence only; manually regenerated when the experiment changes |
| Optional FastAPI + Sionna | Separates Python tracing dependencies from the browser and exposes propagation assumptions | Additional setup; human scattering and measured-room calibration remain missing |
| One seed / 30 epochs | Bounds the first experiment | A preliminary result, without variance estimates or an established optimal training budget |

Do not say the transformer, dataset or simulator is the best choice. Say what each helped test quickly and what comparison would change the decision. The actual pitch was not supplied here, so align the opening problem and intended user with your original pitch.

## MVP priorities and sequence

**Must have now:** explain the sensing setup, run one supervised baseline, show training behavior and held-out transfer metrics, preserve provenance, and state what the evidence can support. These are present. Stop adding visual features for this submission.

**Next experiment:** first audit split grouping, preprocessing and checkpoint alignment. Pin the upstream commit and dataset version. Compare the transformer with a small CNN or feature-based baseline over multiple seeds. Use macro-F1 as the primary score and show per-class errors alongside accuracy. Choose improvements on training/validation data; reserve a fresh untouched target evaluation for the final comparison, since these test results are already visible.

**Then test transfer:** try one inexpensive intervention such as normalization or augmentation with a matched baseline. If a foundation model is the pitched direction, compare masked pretraining plus supervised fine-tuning against supervised-only training with matched labeled examples and fine-tuning budget. Report the extra pretraining budget separately. Do not promise a gain before measuring it.

**Before deployment:** capture labeled data with actual target radios, people and wall conditions; evaluate on held-out sessions and rooms, measure latency on target hardware, and define a failure/abstention behavior. Then decide whether the inference runtime should be local or hosted. Add capture/inference integration before accounts, dashboards or a database.

For a 2.5-hour assignment, the visualization plus one baseline and a clear failure analysis is enough. Sionna and room-transfer controls are supporting exploration; they should not dominate the demo or be presented as essential to the classifier. Describe actual effort and collaborator contributions honestly; do not claim this entire repository was built within the interview timebox unless that is true.

## Remaining evidence gaps

- Training was not rerun locally; results are imported from `ml/runs/har-transformer-scratch`.
- The notebook clones an unpinned repository and modifies a fixed line number for logging. Capture the upstream commit and environment; remove the brittle logging patch or make it optional before attempting a clean reproduction. W&B is optional observability, not required for the demo.
- The saved validation report is 84.16%, consistent with epoch 30, while the summary selects epoch 28 at 84.57%. Check whether the intended checkpoint produced every test report. The artifact mismatch is disclosed in the UI.
- Raw data, split independence, preprocessing, hardware, runtime, and exact transformer internals have not been audited here. Record layer count, hidden size, heads and parameter count before defending detailed architecture decisions.
- No live inference, scene-to-model connection, four-gesture recognition, through-wall validation or pretraining comparison has been demonstrated.

## Suggested explanation

“I scoped the first MVP around the risk that Wi-Fi activity recognition learns its environment rather than transferable activity patterns. The browser scene makes the proposed setup understandable. Separately, we reused a public CSI benchmark and its supervised transformer runner for a bounded Kaggle baseline. The saved run reaches 85.2% standard-test accuracy, but only 34.1% in the cross-environment split, below the majority-class baseline. That tells me to prioritize evaluation hygiene and transfer experiments before a richer product. The simulation and classifier are not connected yet. My next milestone is an audited, reproducible baseline comparison, followed by one controlled transfer intervention and then real hardware validation.”

Source of numbers: local saved result JSON, classification reports and training history. Rebuild the displayed artifacts with `python3 scripts/import_benchmark.py`.
