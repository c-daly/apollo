import type { InspectionVector } from '@logos/sophia-sdk'

/** Validate stored coordinates before deriving any display statistics. */
export function vectorStatistics(vector: InspectionVector) {
  if (
    !Number.isSafeInteger(vector.width) ||
    vector.width < 1 ||
    vector.width > 2048 ||
    vector.real.length !== vector.width ||
    (vector.imaginary != null && vector.imaginary.length !== vector.width) ||
    vector.real.some(value => !Number.isFinite(value)) ||
    vector.imaginary?.some(value => !Number.isFinite(value))
  )
    throw new Error('Retained vector coordinate dimensions are invalid.')

  const magnitudes = vector.real.map((value, index) =>
    Math.hypot(value, vector.imaginary?.[index] ?? 0)
  )
  return {
    magnitudes,
    nonzero: vector.real.filter(
      (value, index) => value !== 0 || (vector.imaginary?.[index] ?? 0) !== 0
    ).length,
    norm: Math.hypot(...magnitudes),
    minimum: Math.min(...magnitudes),
    maximum: Math.max(...magnitudes),
  }
}
