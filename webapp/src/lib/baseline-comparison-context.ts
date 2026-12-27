import { createContext, useContext } from 'react'
import type { BaselineRun } from '@logos/sophia-sdk'
import type { RecordedInvestigation } from './cognitive-inspection'

export type Side = 'reference' | 'candidate'
export type ComparisonRun = RecordedInvestigation & {
  run: BaselineRun
  baselineFile: File
  evidenceFiles: File[]
}
export type Slot = { value?: ComparisonRun; busy: boolean; error?: string }
export type ComparisonState = Record<Side, Slot>
type ComparisonStore = {
  slots: ComparisonState
  loadBaseline: (side: Side, file: File) => Promise<void>
  attachEvidence: (side: Side, files: File[]) => Promise<void>
  remove: (side: Side) => void
}

export const BaselineComparisonContext = createContext<ComparisonStore | null>(
  null
)

export function useBaselineComparison() {
  const value = useContext(BaselineComparisonContext)
  if (!value) throw new Error('BaselineComparisonProvider is missing.')
  return value
}
