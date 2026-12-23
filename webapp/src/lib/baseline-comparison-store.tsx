import { useState, type ReactNode } from 'react'
import {
  BaselineComparisonContext,
  type Side,
  type ComparisonState,
  type Slot,
} from './baseline-comparison-context'
import { importRecordedInvestigation } from './cognitive-inspection'
import { validateRun } from './baseline-comparison'

/** Keep opened run artifacts in memory while navigating Apollo. */
export function BaselineComparisonProvider({
  children,
}: {
  children: ReactNode
}) {
  const [slots, setSlots] = useState<ComparisonState>({
    reference: { busy: false },
    candidate: { busy: false },
  })
  const update = (side: Side, patch: Slot) =>
    setSlots(previous => ({ ...previous, [side]: patch }))

  async function load(side: Side, baselineFile: File, evidenceFiles: File[]) {
    const previous = slots[side].value
    update(side, { value: previous, busy: true })
    try {
      const value = await importRecordedInvestigation([
        baselineFile,
        ...evidenceFiles,
      ])
      if (!value.run)
        throw new Error(
          'Select a canonical baseline.json containing a run manifest and case results.'
        )
      validateRun(value.run)
      update(side, {
        busy: false,
        value: { ...value, run: value.run, baselineFile, evidenceFiles },
      })
    } catch (error) {
      update(side, {
        busy: false,
        value: previous,
        error:
          error instanceof Error
            ? error.message
            : 'Could not read the selected run.',
      })
    }
  }

  return (
    <BaselineComparisonContext.Provider
      value={{
        slots,
        loadBaseline: (side, file) => load(side, file, []),
        attachEvidence: async (side, files) => {
          const previous = slots[side].value
          if (previous) {
            // Separate captures commonly have identical names such as
            // inspection.json. The importer deduplicates records by identity.
            await load(side, previous.baselineFile, [
              ...previous.evidenceFiles,
              ...files,
            ])
          }
        },
        remove: side => update(side, { busy: false }),
      }}
    >
      {children}
    </BaselineComparisonContext.Provider>
  )
}
