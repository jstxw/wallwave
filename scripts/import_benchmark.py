"""Publish saved Kaggle artifacts for the UI; no training or checkpoint loading."""
import csv
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'ml/runs/har-transformer'
DEST = ROOT / 'public/results'
DEST.mkdir(parents=True, exist_ok=True)
results = json.loads((SOURCE / 'transformer_HumanActivityRecognition_results.json').read_text())
config = json.loads((SOURCE / 'transformer_HumanActivityRecognition_config.json').read_text())
summary = json.loads((SOURCE / 'transformer_HumanActivityRecognition_summary.json').read_text())
splits = []
for key, label in [('test', 'Standard test'), ('test_cross_env', 'New environment'), ('test_cross_device', 'New device'), ('test_cross_user', 'New user')]:
    with (SOURCE / f'classification_report_{key}.csv').open() as f:
        rows = list(csv.DictReader(f))
    report = {row['']: row for row in rows}
    metrics = results[key]
    # The upstream f1_score matches the weighted row, not macro F1.
    assert abs(float(report['weighted avg']['f1-score']) - metrics['f1_score']) < 1e-9
    assert abs(float(report['accuracy']['precision']) - metrics['accuracy']) < 1e-9
    classes = [r for r in rows if r[''] not in ('accuracy', 'macro avg', 'weighted avg')]
    assert sum(int(float(r['support'])) for r in classes) == metrics['n_samples']
    splits.append({
        'id': key, 'label': label, 'accuracy': metrics['accuracy'],
        'macroF1': float(report['macro avg']['f1-score']),
        'weightedF1': metrics['f1_score'], 'samples': metrics['n_samples'],
        'majorityBaseline': max(float(r['support']) for r in classes) / metrics['n_samples'],
        'confusionMatrix': f'/results/confusion_matrix_{key}.png',
    })
    shutil.copy2(SOURCE / f'confusion_matrix_{key}.png', DEST)
with (SOURCE / 'training_results.csv').open() as f:
    history = [{key: float(value) for key, value in row.items()} for row in csv.DictReader(f)]
shutil.copy2(SOURCE / 'training_results.png', DEST)
(DEST / 'benchmark.json').write_text(json.dumps({
    'status': 'imported', 'dataset': 'CSI-Bench', 'model': 'Supervised transformer',
    'provenance': 'Imported collaborator-provided Kaggle artifacts from ml/runs/har-transformer; training was not rerun locally.',
    'config': config, 'bestEpoch': summary['best_epoch'], 'splits': splits, 'history': history,
    'scope': 'Offline five-class activity recognition. Independent of the 3D scene and Sionna; no live sensing, four-gesture classifier, foundation-model pretraining, or through-wall validation.',
    'caveats': [
        'One seed (42); no uncertainty estimate or competing model baseline.',
        'Reported split names come from the exported run; raw-data grouping and leakage have not been audited.',
        'Saved validation report is 84.16%, matching epoch 30; the summary reports 84.57% at epoch 28. Checkpoint/report alignment needs verification before making stronger claims.',
        'The notebook clones an unpinned upstream repository and patches a fixed line number. Exact upstream version, hardware, full model architecture and dataset version are not recorded in these exports.',
    ],
}, indent=2) + '\n')
print('Imported four split reports and 30 training epochs into public/results.')
