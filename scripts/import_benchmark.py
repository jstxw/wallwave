"""Publish the saved Kaggle run for the Results page; no training or checkpoint loading.

Reads ml/runs/har-transformer-scratch and writes public/results/benchmark.json plus the
confusion-matrix and training-curve PNGs. Run with: python3 scripts/import_benchmark.py
"""
import csv
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'ml/runs/har-transformer-scratch'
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


def read_report(name):
    with (SOURCE / f'classification_report_{name}.csv').open() as f:
        rows = list(csv.DictReader(f))
    return {row['']: row for row in rows}


def main():
    DEST.mkdir(parents=True, exist_ok=True)
    results = json.loads((SOURCE / f'{PREFIX}_results.json').read_text())
    config = json.loads((SOURCE / f'{PREFIX}_config.json').read_text())
    summary = json.loads((SOURCE / f'{PREFIX}_summary.json').read_text())

    splits = []
    for key, label in SPLITS:
        report = read_report(key)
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
            'confusionMatrix': f'/results/confusion_matrix_{key}.png',
        })
        shutil.copy2(SOURCE / f'confusion_matrix_{key}.png', DEST)

    with (SOURCE / 'training_results.csv').open() as f:
        history = [{
            'epoch': int(row['Epoch']),
            'trainLoss': float(row['Train Loss']), 'valLoss': float(row['Val Loss']),
            'trainAccuracy': float(row['Train Accuracy']), 'valAccuracy': float(row['Val Accuracy']),
        } for row in csv.DictReader(f)]
    assert [h['epoch'] for h in history] == list(range(1, config['epochs'] + 1))
    shutil.copy2(SOURCE / 'training_results.png', DEST)

    best_epoch = summary['best_epoch']
    assert abs(history[best_epoch - 1]['valAccuracy'] - summary['best_val_accuracy']) < 1e-9
    val_report = read_report('val')
    assert abs(float(val_report['accuracy']['precision']) - history[-1]['valAccuracy']) < 1e-9

    (DEST / 'benchmark.json').write_text(json.dumps({
        'status': 'imported',
        'dataset': 'CSI-Bench',
        'task': 'Activity recognition (5 activities)',
        'model': 'Transformer trained from scratch',
        'run': {
            'seed': config['seed'], 'epochs': config['epochs'], 'bestEpoch': best_epoch,
            'code': 'CSI-Bench commit b1beac7', 'hardware': 'Kaggle, 1x Tesla T4',
            'experimentId': summary['experiment_id'], 'source': 'ml/runs/har-transformer-scratch',
        },
        'config': config,
        'bestEpoch': best_epoch,
        'splits': splits,
        'history': history,
        'notes': [
            'One training run (seed 42).',
            'Trained for 30 epochs while still improving. The CSI-Bench authors report 94.5% on seen conditions with longer training.',
            'Validation uses the same rooms as training, so it cannot show the drop in new rooms.',
            'The saved validation report matches epoch 30; the best checkpoint is epoch 28.',
            'Code: CSI-Bench commit b1beac7, run on a Kaggle T4 GPU.',
        ],
    }, indent=2) + '\n')
    print(f'Imported {len(splits)} test splits and {len(history)} training epochs into {DEST.relative_to(ROOT)}.')


if __name__ == '__main__':
    main()
