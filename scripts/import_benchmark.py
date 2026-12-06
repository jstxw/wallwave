"""Publish the saved Kaggle runs for the Results page; no training or checkpoint loading.

Reads two runs of the same model and writes public/results/benchmark.json plus confusion-matrix PNGs:
  ml/runs/har-transformer-scratch     30 labeled epochs from scratch (the baseline)
  ml/runs/har-transformer-pretrained  10 epochs of masked pretraining without labels, then 20 labeled epochs
The top-level `splits`, `history`, `run` and `bestEpoch` stay the from-scratch baseline (other code reads them);
both runs are under `runs`. Run with: python3 scripts/import_benchmark.py
"""
import csv
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RUNS = ROOT / 'ml/runs'
DEST = ROOT / 'public/results'
PREFIX = 'transformer_HumanActivityRecognition'

# Split id in the run -> plain label on the page.
SPLITS = [
    ('test', 'Seen conditions'),
    ('test_cross_user', 'New people'),
    ('test_cross_env', 'New rooms'),
    ('test_cross_device', 'New devices'),
]
# Activity id in the reports -> plain label on the page (display order).
ACTIVITIES = [
    ('walking', 'Walking'),
    ('running', 'Running'),
    ('jumping', 'Jumping'),
    ('wavinghand', 'Waving'),
    ('seated-breathing', 'Sitting, breathing'),
]


def read_report(source, name):
    with (source / f'classification_report_{name}.csv').open() as f:
        rows = list(csv.DictReader(f))
    return {row['']: row for row in rows}


def import_run(folder, png_prefix):
    """Splits, history and checkpoint info for one run; copies its confusion matrices to DEST."""
    source = RUNS / folder
    results = json.loads((source / f'{PREFIX}_results.json').read_text())
    config = json.loads((source / f'{PREFIX}_config.json').read_text())
    summary = json.loads((source / f'{PREFIX}_summary.json').read_text())

    splits = []
    for key, label in SPLITS:
        report = read_report(source, key)
        metrics = results[key]
        classes = [report[a] for a, _ in ACTIVITIES]
        assert set(report) == {a for a, _ in ACTIVITIES} | {'accuracy', 'macro avg', 'weighted avg'}, key
        # The upstream f1_score is the weighted average, not macro F1.
        assert abs(float(report['weighted avg']['f1-score']) - metrics['f1_score']) < 1e-9, key
        assert abs(float(report['accuracy']['precision']) - metrics['accuracy']) < 1e-9, key
        supports = [int(float(r['support'])) for r in classes]
        assert sum(supports) == metrics['n_samples'], key
        activities = []
        for (activity, activity_label), row, support in zip(ACTIVITIES, classes, supports):
            recall = float(row['recall'])
            correct = round(recall * support)
            assert abs(correct / support - recall) < 1e-9, (key, activity)
            activities.append({
                'id': activity, 'label': activity_label, 'recall': recall,
                'precision': float(row['precision']), 'f1': float(row['f1-score']),
                'support': support, 'correct': correct,
            })
        walking = supports[0]
        assert walking == max(supports), key
        splits.append({
            'id': key, 'label': label, 'accuracy': metrics['accuracy'],
            'macroF1': float(report['macro avg']['f1-score']),
            'weightedF1': metrics['f1_score'], 'loss': metrics['loss'], 'samples': metrics['n_samples'],
            # Accuracy of always answering "walking", the most common activity.
            'majorityBaseline': walking / metrics['n_samples'],
            'activities': activities,
            'confusionMatrix': f'/results/{png_prefix}{key}.png',
        })
        shutil.copy2(source / f'confusion_matrix_{key}.png', DEST / f'{png_prefix}{key}.png')

    with (source / 'training_results.csv').open() as f:
        history = [{
            'epoch': int(row['Epoch']),
            'trainLoss': float(row['Train Loss']), 'valLoss': float(row['Val Loss']),
            'trainAccuracy': float(row['Train Accuracy']), 'valAccuracy': float(row['Val Accuracy']),
        } for row in csv.DictReader(f)]
    assert [h['epoch'] for h in history] == list(range(1, config['epochs'] + 1))

    best_epoch = summary['best_epoch']
    assert abs(history[best_epoch - 1]['valAccuracy'] - summary['best_val_accuracy']) < 1e-9
    # The saved validation report is from the last epoch, not the best checkpoint.
    val_report = read_report(source, 'val')
    assert abs(float(val_report['accuracy']['precision']) - history[-1]['valAccuracy']) < 1e-9
    return {
        'run': {
            'seed': config['seed'], 'epochs': config['epochs'], 'bestEpoch': best_epoch,
            'code': 'CSI-Bench commit b1beac7', 'hardware': 'Kaggle, 1x Tesla T4',
            'experimentId': summary['experiment_id'], 'source': f'ml/runs/{folder}',
        },
        'config': config, 'bestEpoch': best_epoch, 'splits': splits, 'history': history,
    }


def import_pretraining(folder):
    """Masked-reconstruction pretraining: error on the hidden time steps per epoch."""
    source = RUNS / folder / 'pretrain'
    config = json.loads((source / 'pretrain_config.json').read_text())
    with (source / 'pretrain_history.csv').open() as f:
        rows = list(csv.DictReader(f))
    history = [{
        'epoch': int(r['epoch']),
        'trainError': float(r['train_masked_mse']), 'valError': float(r['val_masked_mse']),
        'trainPredictZeros': float(r['train_predict_zeros_mse']), 'valPredictZeros': float(r['val_predict_zeros_mse']),
    } for r in rows]
    assert [h['epoch'] for h in history] == list(range(1, config['epochs'] + 1))
    return {
        'epochs': config['epochs'], 'maskRatio': config['mask_ratio'], 'span': config['span'],
        'windows': int(rows[0]['train_samples']), 'valWindows': int(rows[0]['val_samples']),
        # Error of predicting zeros (each sample's mean) on the validation windows: the "no learning" line.
        'predictZeros': history[-1]['valPredictZeros'],
        'history': history,
    }


def check_against_comparison(scratch, pretrained):
    """comparison.json (written by the notebook, 4 decimals) must agree with the imported reports."""
    comparison = json.loads((RUNS / 'har-transformer-pretrained/comparison.json').read_text())['splits']
    for name, run in (('scratch', scratch), ('pretrained', pretrained)):
        for split in run['splits']:
            expected = comparison[split['id']][name]
            assert abs(round(split['accuracy'], 4) - expected['accuracy']) < 1.5e-4, (name, split['id'])
            assert abs(round(split['macroF1'], 4) - expected['macro_f1']) < 1.5e-4, (name, split['id'])


def main():
    DEST.mkdir(parents=True, exist_ok=True)
    scratch = import_run('har-transformer-scratch', 'confusion_matrix_')
    pretrained = import_run('har-transformer-pretrained', 'confusion_matrix_pretrained_')
    pretrained['pretraining'] = import_pretraining('har-transformer-pretrained')
    check_against_comparison(scratch, pretrained)
    shutil.copy2(RUNS / 'har-transformer-scratch/training_results.png', DEST)
    # Same data, labeled examples and seed in both runs.
    assert [s['samples'] for s in scratch['splits']] == [s['samples'] for s in pretrained['splits']]
    assert scratch['run']['seed'] == pretrained['run']['seed']

    (DEST / 'benchmark.json').write_text(json.dumps({
        'status': 'imported',
        'dataset': 'CSI-Bench',
        'task': 'Activity recognition (5 activities)',
        'model': 'Transformer trained from scratch',
        # The from-scratch baseline, as before (src/demo/stage.tsx reads `splits`).
        **scratch,
        'runs': {
            'scratch': {
                'id': 'scratch', 'label': 'From scratch', 'labeledEpochs': scratch['run']['epochs'],
                'pretrainingEpochs': 0, **scratch,
            },
            'pretrained': {
                'id': 'pretrained', 'label': 'Pretrained', 'labeledEpochs': pretrained['run']['epochs'],
                'pretrainingEpochs': pretrained['pretraining']['epochs'], **pretrained,
            },
        },
        'notes': [
            'One training run per model (seed 42), so differences of a few points may be noise.',
            'From scratch: 30 labeled epochs, stopped while still improving. The CSI-Bench authors report 94.5% on seen conditions with longer training.',
            'Pretrained: 10 epochs rebuilding hidden parts of unlabeled training windows, then 20 labeled epochs, so it had 10 fewer labeled epochs.',
            'Pretraining saw only the 21,473 training windows; published Wi-Fi foundation models pretrain on millions.',
            'Validation uses the same rooms as training, so it cannot show the drop in new rooms.',
            "The saved validation reports match each run's last epoch; the best checkpoints are epoch 28 (from scratch) and 19 (pretrained).",
            'Code: CSI-Bench commit b1beac7, run on a Kaggle T4 GPU.',
        ],
    }, indent=2) + '\n')
    print(f'Imported 2 runs x {len(SPLITS)} test splits, {len(scratch["history"])} + {len(pretrained["history"])} '
          f'labeled epochs and {pretrained["pretraining"]["epochs"]} pretraining epochs into {DEST.relative_to(ROOT)}.')


if __name__ == '__main__':
    main()
