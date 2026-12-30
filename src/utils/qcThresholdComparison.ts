import type { BrandAliasPair } from '../types/brandAlias'
import type { AppSettings, QcThresholdSettings } from '../types/settings'
import type { QcComparisonField, QcResult, QcVerdict } from '../types/qc'
import { isBrandAliasMatch } from './brandAliasMatch'

export type QcComparisonOptions = {
  brandAliases?: readonly BrandAliasPair[]
}

export type QcCompareOutcome = 'MATCH' | 'MISMATCH' | 'REVIEW'

export type QcResolvedComparison = QcComparisonField & {
  outcome: QcCompareOutcome
}

/** Live view of a QC row using current thresholds and brand aliases (not stored verdict). */
export type QcResultEvaluation = {
  verdict: QcVerdict
  comparisons: QcResolvedComparison[]
  failReason: string
}

/** Fixed price tolerance in QC comparisons (not exposed in Settings). */
const DEFAULT_PRICE_VARIANCE_PERCENT = 15

export function normalizeLoose(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function tokenSet(value: string): string[] {
  return normalizeLoose(value).split(' ').filter(Boolean)
}

/** 0–100 similarity based on shared tokens vs the longer token list. */
export function titleSimilarityPercent(source: string, target: string): number {
  const a = tokenSet(source)
  const b = tokenSet(target)
  if (a.length === 0 && b.length === 0) return 100
  if (a.length === 0 || b.length === 0) return 0
  const setB = new Set(b)
  const matches = a.filter((w) => setB.has(w)).length
  return Math.round((matches / Math.max(a.length, b.length)) * 100)
}

function picsumSeed(url: string): string {
  const match = url.match(/\/seed\/([^/]+)\//)
  return match ? decodeURIComponent(match[1]) : url
}

/** Demo-friendly image similarity from URL seeds (0–100). */
export function imageSimilarityPercent(sourceUrl: string, targetUrl: string): number {
  if (!sourceUrl || !targetUrl) return 0
  if (sourceUrl === targetUrl) return 100
  return titleSimilarityPercent(picsumSeed(sourceUrl), picsumSeed(targetUrl))
}

/** Absolute percent difference between two prices (0–100+). */
export function priceVariancePercent(source: string, target: string): number {
  const parse = (value: string) => {
    const n = Number.parseFloat(value.replace(/[^0-9.-]+/g, ''))
    return Number.isFinite(n) ? n : null
  }
  const s = parse(source)
  const t = parse(target)
  if (s === null || t === null) return 100
  if (s === 0 && t === 0) return 0
  const base = Math.max(Math.abs(s), Math.abs(t))
  if (base === 0) return 0
  return Math.round((Math.abs(s - t) / base) * 100)
}

export function exactCompareOutcome(source: string, target: string): QcCompareOutcome {
  if (!source || source === '—' || !target || target === '—') return 'REVIEW'
  return normalizeLoose(source) === normalizeLoose(target) ? 'MATCH' : 'MISMATCH'
}

/** Strip symbols/spaces so QFS-400 and QFS400 compare as the same token. */
export function normalizeModelNumber(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function longestCommonSubstringLength(a: string, b: string): number {
  if (!a.length || !b.length) return 0
  let max = 0
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      let len = 0
      while (i + len < a.length && j + len < b.length && a[i + len] === b[j + len]) {
        len++
      }
      if (len > max) max = len
    }
  }
  return max
}

/** Symbol-normalized exact match, or partial (prefix/suffix/substring/contiguous overlap). */
export function modelNumbersEquivalent(source: string, target: string): boolean {
  const a = normalizeModelNumber(source)
  const b = normalizeModelNumber(target)
  if (!a || !b) return false
  if (a === b) return true

  const shorter = a.length <= b.length ? a : b
  const longer = a.length <= b.length ? b : a

  if (shorter.length >= 2 && longer.includes(shorter)) return true

  const common = longestCommonSubstringLength(a, b)
  if (common >= 3 && common >= Math.ceil(shorter.length * 0.6)) return true

  return false
}

export function modelCompareOutcome(source: string, target: string): QcCompareOutcome {
  if (!source || source === '—' || !target || target === '—') return 'REVIEW'
  return modelNumbersEquivalent(source, target) ? 'MATCH' : 'MISMATCH'
}

export function outcomeFromSimilarityPercent(
  sim: number,
  thresholdPercent: number,
): QcCompareOutcome {
  if (sim >= thresholdPercent) return 'MATCH'
  if (sim >= Math.round(thresholdPercent * 0.65)) return 'REVIEW'
  return 'MISMATCH'
}

export function comparisonOutcomeForKey(
  key: string,
  sourceValue: string,
  targetValue: string,
  thresholds: QcThresholdSettings,
  options?: QcComparisonOptions,
  similarityPercent?: number,
): QcCompareOutcome {
  switch (key) {
    case 'title': {
      const sim =
        similarityPercent != null ? similarityPercent : titleSimilarityPercent(sourceValue, targetValue)
      return outcomeFromSimilarityPercent(sim, thresholds.titleSimilarityPercent)
    }
    case 'image': {
      const sim =
        similarityPercent != null ? similarityPercent : imageSimilarityPercent(sourceValue, targetValue)
      return outcomeFromSimilarityPercent(sim, thresholds.imageSimilarityPercent)
    }
    case 'price': {
      const variance = priceVariancePercent(sourceValue, targetValue)
      if (variance <= DEFAULT_PRICE_VARIANCE_PERCENT) return 'MATCH'
      if (variance <= DEFAULT_PRICE_VARIANCE_PERCENT + 10) return 'REVIEW'
      return 'MISMATCH'
    }
    case 'brand': {
      const aliases = options?.brandAliases
      if (aliases?.length && isBrandAliasMatch(sourceValue, targetValue, aliases)) {
        return 'MATCH'
      }
      return exactCompareOutcome(sourceValue, targetValue)
    }
    case 'model':
      return modelCompareOutcome(sourceValue, targetValue)
    default:
      return exactCompareOutcome(sourceValue, targetValue)
  }
}

export function deriveVerdictFromComparisons(
  comparisons: QcComparisonField[],
  thresholds: QcThresholdSettings,
  options?: QcComparisonOptions,
): QcVerdict {
  if (comparisons.some((field) => field.key === 'error')) {
    return 'FAIL'
  }

  let hasMismatch = false
  let hasReview = false
  for (const field of comparisons) {
    if (field.key === 'error') continue
    const outcome = comparisonOutcomeForKey(
      field.key,
      field.sourceValue,
      field.targetValue,
      thresholds,
      options,
      field.similarityPercent,
    )
    if (outcome === 'MISMATCH') hasMismatch = true
    if (outcome === 'REVIEW') hasReview = true
  }
  if (hasMismatch) return 'FAIL'
  if (hasReview) return 'MANUAL_REVIEW'
  return 'PASS'
}

function buildFailReason(result: QcResult, evaluation: Pick<QcResultEvaluation, 'verdict' | 'comparisons'>): string {
  const errorField = result.comparisons.find((c) => c.key === 'error')
  if (errorField?.targetValue?.trim()) {
    const msg = errorField.targetValue.trim()
    return msg.startsWith('FAIL:') ? msg : `FAIL: ${msg}`
  }

  if (evaluation.verdict === 'PASS') return '—'

  for (const field of evaluation.comparisons) {
    if (field.key === 'error') continue
    if (field.outcome === 'MISMATCH') {
      return `FAIL: ${field.label} Mismatch`
    }
  }

  if (evaluation.verdict === 'MANUAL_REVIEW') return 'Manual review required'
  if (evaluation.verdict === 'FAIL') return 'FAIL: Verdict'
  return '—'
}

/**
 * Resolve verdict and per-field outcomes from comparison values + current settings.
 * Use everywhere the UI or export displays QC results (ignores stored `result.verdict`).
 */
export function resolveQcResultEvaluation(
  result: QcResult,
  thresholds: QcThresholdSettings,
  options?: QcComparisonOptions,
): QcResultEvaluation {
  const comparisons: QcResolvedComparison[] = result.comparisons.map((field) => ({
    ...field,
    outcome:
      field.key === 'error'
        ? 'MISMATCH'
        : comparisonOutcomeForKey(
            field.key,
            field.sourceValue,
            field.targetValue,
            thresholds,
            options,
            field.similarityPercent,
          ),
  }))

  const verdict = deriveVerdictFromComparisons(result.comparisons, thresholds, options)
  const failReason = buildFailReason(result, { verdict, comparisons })

  return { verdict, comparisons, failReason }
}

export function resolvedComparisonOutcome(
  evaluation: QcResultEvaluation,
  comparisonKey: string,
): QcCompareOutcome | null {
  const field = evaluation.comparisons.find((c) => c.key === comparisonKey)
  return field?.outcome ?? null
}

/** Apply shared QC thresholds to a finished result (batch demo / live QC). */
export function applyQcThresholdsToResult(
  result: QcResult,
  thresholds: Pick<AppSettings, keyof QcThresholdSettings>,
  options?: QcComparisonOptions,
): QcResult {
  const verdict = resolveQcResultEvaluation(result, thresholds, options).verdict
  if (verdict === result.verdict) return result
  return { ...result, verdict }
}
