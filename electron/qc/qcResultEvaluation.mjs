import { comparisonOutcomeForKey, deriveVerdictFromOutcomes } from './listingCompare.mjs'

function buildFailReason(result, verdict, comparisons) {
  const errorField = (result.comparisons ?? []).find((c) => c.key === 'error')
  if (errorField?.targetValue?.trim()) {
    const msg = errorField.targetValue.trim()
    return msg.startsWith('FAIL:') ? msg : `FAIL: ${msg}`
  }
  if (verdict === 'PASS') return '—'
  for (const field of comparisons) {
    if (field.key === 'error') continue
    if (field.outcome === 'MISMATCH') return `FAIL: ${field.label} Mismatch`
  }
  if (verdict === 'MANUAL_REVIEW') return 'Manual review required'
  if (verdict === 'FAIL') return 'FAIL: Verdict'
  return '—'
}

/**
 * Resolve verdict and outcomes from stored comparison values + current thresholds (export / main).
 * Mirrors renderer `resolveQcResultEvaluation`.
 */
export function evaluateQcResult(result, thresholds, brandAliases = []) {
  const rows = Array.isArray(result?.comparisons) ? result.comparisons : []
  const comparisons = rows.map((field) => ({
    ...field,
    outcome:
      field.key === 'error'
        ? 'MISMATCH'
        : comparisonOutcomeForKey(
            field.key,
            field.sourceValue,
            field.targetValue,
            thresholds,
            brandAliases,
            field.similarityPercent,
          ),
  }))

  const rollup = comparisons.filter((c) => c.key !== 'error')
  const verdict = comparisons.some((c) => c.key === 'error')
    ? 'FAIL'
    : deriveVerdictFromOutcomes(rollup)
  const failReason = buildFailReason(result, verdict, comparisons)

  return { verdict, comparisons, failReason }
}

export function resolvedExportVerdict(result, resolution) {
  if (!resolution) return result?.verdict ?? 'MANUAL_REVIEW'
  const thresholds = {
    titleSimilarityPercent: resolution.titleSimilarityPercent,
    imageSimilarityPercent: resolution.imageSimilarityPercent,
  }
  return evaluateQcResult(result, thresholds, resolution.brandAliases ?? []).verdict
}