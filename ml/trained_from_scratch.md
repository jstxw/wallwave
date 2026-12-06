# Baseline: time-step Transformer trained from scratch (CSI-Bench activity recognition)

**In one sentence:** the model recognises activities well in conditions it was trained on (85%), but with a new user, room or device it does worse than always guessing "walking" (31–47% vs ~51%).

![Accuracy by test split](figures/trained_from_scratch_accuracy_by_split.png)

## Results

| Test split | What it tests | Samples | Accuracy | Macro F1 | Weighted F1 | Loss |
|---|---|---:|---:|---:|---:|---:|
| `test` (seen conditions) | Same users, rooms and devices as training | 4,602 | **85.2%** | **0.786** | 0.854 | 0.40 |
| `test_cross_user` | People not seen in training | 12,109 | **47.4%** | **0.304** | 0.451 | 3.14 |
| `test_cross_env` | Rooms not seen in training | 6,650 | **34.1%** | **0.214** | 0.347 | 4.26 |
| `test_cross_device` | Wi-Fi devices not seen in training | 9,631 | **31.1%** | **0.249** | 0.329 | 4.36 |

How to read these numbers:

- **Always guessing "walking" scores about 51% accuracy.** Walking makes up 50.5–51.9% of every split, so 51% is the real floor for accuracy, not the 20% you'd expect from 5 classes. All three new-condition splits fall below it.
- **Macro F1 averages the 5 activities equally**, so it isn't inflated by walking. Random guessing scores 0.20. Across the new-condition splits it's 0.21–0.30, close to random.
- **Weighted F1** is the `f1_score` CSI-Bench writes to its results JSON. Walking dominates it, so this document leads with macro F1.
- **Loss jumps from 0.40 to 3–4** on new conditions. The model isn't just unsure there; it's confidently wrong.

### By activity (F1)

| Activity | Seen conditions | New users | New rooms | New devices |
|---|---:|---:|---:|---:|
| Walking | 0.95 | 0.69 | 0.55 | 0.45 |
| Seated breathing | 0.82 | 0.27 | **0.04** | 0.28 |
| Waving hand | 0.78 | 0.26 | 0.14 | 0.27 |
| Running | 0.77 | 0.15 | 0.22 | 0.14 |
| Jumping | 0.62 | 0.15 | 0.12 | 0.12 |

In new rooms, seated breathing (the subtlest signal) is almost never recognised: 21 of 860 samples correct (2.4%). Everything except walking falls to roughly random levels.

### Compared with the CSI-Bench repository

| Split | Ours (30 epochs, 1 seed) | [CSI-Bench repo](https://github.com/Jenny-Zhu/CSI-Bench-Real-WiFi-Sensing-Benchmark/blob/main/RESULTS.md) |
|---|---:|---:|
| Seen conditions | 85.2% | 94.5% ± 0.5 (up to 100 epochs, 3 seeds) |
| New devices | 31.1% | 35.1% ± 4.1\* |
| New rooms | 34.1% | 37.1% ± 4.6\* |
| New users | 47.4% | 48.7% ± 0.5\* |

\* The repo publishes no single-task results for new conditions; these come from its multitask (LoRA) Transformer.

- **New conditions:** we're within about 1–4 points of the repo, so the failure in new conditions isn't a bug in our setup.
- **Seen conditions:** we're about 9 points lower, most likely because we trained for 30 epochs instead of up to 100 (see the training curves below). We haven't tested this.
- **The key point:** even the repo's fully trained models get only 35–49% in new conditions. Training longer improves accuracy in seen conditions but doesn't solve the new-room problem. **That gap is what this project targets.**

## Training

![Training curves](runs/har-transformer-scratch/training_results.png)

- **It stopped before it finished improving.** Validation accuracy was still climbing: 78.4% at epoch 24, 84.6% at epoch 28 (the best checkpoint), 84.2% at epoch 30. Training loss was still falling steadily, and validation loss was still trending down, though noisily.
- **No overfitting.** Final training accuracy (85.2%) is close to validation accuracy (84.2%). More training would likely help.

### Confusion matrices

| Seen conditions | New rooms |
|---|---|
| ![Confusion matrix, seen conditions](runs/har-transformer-scratch/confusion_matrix_test.png) | ![Confusion matrix, new rooms](runs/har-transformer-scratch/confusion_matrix_test_cross_env.png) |

In seen conditions most predictions fall on the diagonal. In new rooms they spread across the row, mostly onto running and walking.

## Setup

| | |
|---|---|
| Task | CSI-Bench `HumanActivityRecognition`: 5 activities (walking, running, jumping, waving hand, seated breathing) |
| Input | Wi-Fi CSI amplitude windows of 500 time steps × 232 features, normalised per sample |
| Data splits | train 21,473 · validation 4,601 · test 4,602 · new users 12,109 · new rooms 6,650 · new devices 9,631 |
| Model | **Time-step Transformer**: CSI-Bench's `transformer` baseline. A 4-layer encoder-only Transformer (8 heads, 256 dimensions), one token per time step, average pooling, 3.35M parameters |
| Training | AdamW, learning rate 1e-3, weight decay 1e-5, batch 128, **30 epochs** (2 warmup, then cosine decay), early-stopping patience 15 (never triggered), seed 42 |
| Checkpoint | Lowest validation loss: epoch 28 (validation accuracy 84.6%) |
| Hardware and time | Kaggle, 1× Tesla T4, 3 h 45 min in total: ~36 min for epoch 1 (probably the first read of the data files), ~5 min per epoch after that, ~50 min of evaluation |
| Code | CSI-Bench commit `b1beac7`, via [trained_from_scratch.ipynb](trained_from_scratch.ipynb); Kaggle notebook v4, dataset v12 |
| Run IDs | CSI-Bench `params_6cdd2862e6` · W&B run `isejvn1a` (project `csi-bench`) |

## Known limitations

- **Undertrained.** 30 epochs, while the model was still improving.
- **One seed.** Differences of a few points between runs could be noise.
- **The validation set uses the same rooms as training,** so it can't flag the new-room failure while training.

## Next

1. **Prepared, not yet run:** MAE-style masked pretraining on unlabeled training CSI, then fine-tuning, with the same total budget (10 + 20 epochs vs 30). See [pretrained.ipynb](pretrained.ipynb).
2. Train to a plateau with the repo's settings (up to 100 epochs, patience 15, 5 warmup epochs) on seeds 42, 43 and 44.
3. Hold out rooms from training as a new-room validation set, so models are chosen without touching the test rooms.
4. Later: compare a ViT encoder, weight the loss by class, and adapt to new rooms with adapters.

## Files

Raw outputs are in [runs/har-transformer-scratch/](runs/har-transformer-scratch/): the model weights (`best_model.pt`), results JSON, a classification report and confusion matrix for each split, training history and the run config.
