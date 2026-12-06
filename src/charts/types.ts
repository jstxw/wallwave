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

export type Benchmark = {
  status: string
  dataset: string
  task: string
  model: string
  run: { seed: number; epochs: number; bestEpoch: number; code: string; hardware: string; experimentId: string; source: string }
  bestEpoch: number
  splits: SplitResult[]
  history: EpochResult[]
  notes: string[]
}

export const percent = (value: number, digits = 1) => `${(value * 100).toFixed(digits)}%`
