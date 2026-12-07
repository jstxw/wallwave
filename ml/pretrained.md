# Pretrained: masked pretraining, then fine-tuning (CSI-Bench activity recognition)

**In one sentence:** spending 10 of the 30 epochs on unlabeled masked pretraining gave about the same accuracy in seen
conditions and small, mixed changes in new ones — slightly better macro F1 on all three new-condition splits, with one
seed, so the differences may be noise.

![From scratch vs pretrained](runs/har-transformer-pretrained/comparison.png)

## Results

Same model, labeled data, settings and seed as [the from-scratch baseline](trained_from_scratch.md); the only change is
how the 30 epochs are spent.

| Test split | Accuracy: scratch → pretrained | Macro F1: scratch → pretrained |
|---|---:|---:|
| Seen conditions | 85.2% → 84.9% (−0.3) | 0.786 → 0.766 (−0.020) |
| New people | 47.4% → **51.5%** (+4.1) | 0.304 → **0.333** (+0.029) |
| New rooms | 34.1% → 32.0% (−2.1) | 0.214 → **0.222** (+0.008) |
| New devices | 31.1% → 32.6% (+1.5) | 0.250 → **0.277** (+0.027) |

- **Still the same problem.** Always guessing "walking" scores about 51%. New people now just reach that; new rooms and
  new devices stay well below it.
- **Macro F1 rose a little on every new-condition split** while seen conditions dipped slightly. That is the direction
  pretraining is meant to push, but with one seed these gaps are within the run-to-run swing we saw near the end of
  training (about 2 points between neighbouring epochs).
- **Fewer labeled epochs, same validation accuracy.** The pretrained model's best validation accuracy was 85.4% at
  fine-tuning epoch 19, versus 84.6% at epoch 28 from scratch.

**Why no gain in new rooms (our best guess, not yet tested).** Pretraining only saw the training split, so the same
rooms as the labelled data, and most of the CSI signal comes from the room itself. Filling in hidden parts mostly teaches
the model those rooms; nothing in the objective rewards ignoring the room, so 10 epochs on a few rooms can't make it
room-independent. This is the argument for the next steps: pretrain on many more rooms, and adapt with a few labelled
examples from each new room. The −2.1 points are also within the ~2-point swing between neighbouring epochs.

### By activity (recall: how often each activity was recognised)

| Activity | Seen | New people | New rooms | New devices |
|---|---:|---:|---:|---:|
| Walking | 94 → 94% | 75 → 79% | 51 → 46% | 36 → 32% |
| Running | 73 → 77% | 13 → 12% | 37 → 32% | 13 → 25% |
| Jumping | 66 → **45%** | 15 → 7% | 14 → 12% | 12 → 9% |
| Waving | 84 → 76% | 22 → 28% | 13 → 17% | 28 → **42%** |
| Sitting, breathing | 78 → **93%** | 25 → **44%** | 2 → 9% | 48 → 54% |

Pretraining changed *which* activities the model gets right more than how many: the subtle, rhythmic ones (sitting and
breathing, waving) improved, jumping got worse.

## Pretraining

![Masked-reconstruction loss](runs/har-transformer-pretrained/pretrain/pretrain_loss.png)

The encoder learned to rebuild hidden CSI: error on the hidden time steps fell from 0.37 in the first epoch to 0.139
(training) and **0.134** (validation), against 0.489 for predicting zeros (the per-sample mean). It levelled off by epoch 8–10, so more pretraining epochs on the
same 21k windows would likely not help much.

## Setup

| | |
|---|---|
| Design | 10 epochs of masked-reconstruction pretraining (no labels) + 20 epochs of supervised fine-tuning, vs 30 epochs from scratch. Total compute matches within ~0.5% (the encoder does almost all the work in both stages) |
| Pretraining | Each 500 × 232 window cut into spans of 25 time steps; half hidden (learned mask token); a linear head rebuilds them; loss on hidden steps only. Training split only (21,473 windows), labels ignored; validation split for monitoring only; no test data read |
| Fine-tuning | CSI-Bench's own runner, identical settings to the baseline (AdamW, lr 1e-3, batch 128, 2 warmup epochs, patience 15, seed 42), starting from the pretrained encoder; the classifier head starts random |
| Code and hardware | CSI-Bench commit `b1beac7` (same as the baseline), Kaggle Tesla T4, [pretrained.ipynb](pretrained.ipynb) |
| Time | 3.1 h in total: pretraining 37 min, fine-tuning with test evaluation 149 min |
| W&B | group `har-transformer-pretrained-10+20-seed42`: [pretraining run](https://wandb.ai/richardli0-wat-ai/csi-bench/runs/83vjf5cs), [fine-tuning run](https://wandb.ai/richardli0-wat-ai/csi-bench/runs/1vghuagk) |

## What this does and doesn't show

- **Preliminary:** one seed per model. Run seeds 43 and 44 for both before reading anything into gaps of a few points.
- **A trade-off test:** the pretrained model gets 10 fewer labeled epochs. It doesn't say whether pretraining helps
  *on top of* full labeled training, and neither model trained until it stopped improving.
- **Small unlabeled data:** pretraining saw only the 21k training windows. Published Wi-Fi foundation models pretrain on
  millions of samples and report that data scale is the bottleneck, so a small effect here is not surprising.

## Next

1. Seeds 43 and 44 for both runs (about 7 GPU hours each pair).
2. More unlabeled CSI for pretraining: the other CSI-Bench tasks' training windows, without their labels — after
   checking that none come from this task's test rooms, people or devices (that would leak the test conditions).
3. Test the encoder where pretraining should matter most: fine-tune with only 10% of the labels.
4. A ViT-style patch encoder with MAE pretraining (visible patches only), compared on the same splits.

## Files

Raw outputs in [runs/har-transformer-pretrained/](runs/har-transformer-pretrained/): fine-tuned weights (`best_model.pt`),
results JSON, classification reports and confusion matrices per split, training history, `comparison.json`, and the
pretraining outputs in `pretrain/` (encoder weights, loss history and plot, config).
