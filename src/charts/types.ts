/** Shape of public/results/benchmark.json (written by scripts/import_benchmark.py). */
export type ActivityResult = {
  id: string
  label: string
  /** Share of this activity's samples labelled correctly (0..1). */
  recall: number
  precision: number
  f1: number
  support: number
  correct: number
}

export type SplitResult = {
  id: string
  label: string
  accuracy: number
  macroF1: number
  weightedF1: number
  loss: number
  samples: number
  /** Accuracy of always answering "walking", the most common activity (0..1). */
  majorityBaseline: number
  activities: ActivityResult[]
  confusionMatrix: string
}

export type EpochResult = { epoch: number; trainLoss: number; valLoss: number; trainAccuracy: number; valAccuracy: number }

export type RunInfo = { seed: number; epochs: number; bestEpoch: number; code: string; hardware: string; experimentId: string; source: string }

/** Masked-reconstruction pretraining: error on the hidden time steps per epoch. */
export type PretrainEpoch = { epoch: number; trainError: number; valError: number; trainPredictZeros: number; valPredictZeros: number }
export type Pretraining = {
  epochs: number
  maskRatio: number
  span: number
  windows: number
  valWindows: number
  /** Validation error of predicting zeros (each sample's mean): the "no learning" line. */
  predictZeros: number
  history: PretrainEpoch[]
}

export type ModelId = 'scratch' | 'pretrained'

/** One trained model: the same test splits, its labeled-training history and checkpoint. */
export type ModelRun = {
  id: ModelId
  label: string
  labeledEpochs: number
  pretrainingEpochs: number
  run: RunInfo
  bestEpoch: number
  splits: SplitResult[]
  history: EpochResult[]
  pretraining?: Pretraining
}

export type Benchmark = {
  status: string
  dataset: string
  task: string
  model: string
  /** The from-scratch baseline (kept at the top level for older readers). */
  run: RunInfo
  bestEpoch: number
  splits: SplitResult[]
  history: EpochResult[]
  runs: { scratch: ModelRun; pretrained: ModelRun }
  notes: string[]
}

export const percent = (value: number, digits = 1) => `${(value * 100).toFixed(digits)}%`
