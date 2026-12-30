import type { QcResult } from '../types/qc'
import type { QcResolutionParams } from '../types/qcResolution'
import {
  resolveQcResultEvaluation,
  resolvedComparisonOutcome,
  type QcCompareOutcome,
  type QcResultEvaluation,
} from './qcThresholdComparison'

export type LiveCompareResult = 'YES' | 'NO' | '—'

const COMPARISON_RESULT_COLUMNS: { key: string; header: string }[] = [
  { key: 'brand', header: 'Brand result' },
  { key: 'model', header: 'Model number result' },
  { key: 'pack', header: 'Pack size result' },
  { key: 'upc', header: 'UPC result' },
  { key: 'title', header: 'Title result' },
  { key: 'image', header: 'Image result' },
]

export function liveOutputComparisonColumns() {
  return COMPARISON_RESULT_COLUMNS
}

function identityValue(result: QcResult, ...keys: string[]): string {
  for (const key of keys) {
    const field = result.identity.find((f) => f.key === key)
    if (field?.value?.trim()) return field.value.trim()
  }
  return '—'
}

export function liveOutputSku(result: QcResult): string {
  return identityValue(result, 'sku', 'part_sku', 'vendor_sku') || result.id || '—'
}

export function liveOutputAsin(result: QcResult): string {
  return identityValue(result, 'listing_id', 'asin')
}

export function liveOutputBrand(result: QcResult): string {
  return identityValue(result, 'brand', 'line')
}

export function liveOutputSource(result: QcResult): string {
  return result.liveSource ?? 'Upload'
}

export function liveOutputEvaluation(
  result: QcResult,
  params: QcResolutionParams,
): QcResultEvaluation {
  return resolveQcResultEvaluation(result, params, { brandAliases: params.brandAliases })
}

export function liveOutputVerdict(result: QcResult, params: QcResolutionParams) {
  return liveOutputEvaluation(result, params).verdict
}

function outcomeToYesNo(outcome: QcCompareOutcome | null): LiveCompareResult {
  if (outcome === 'MATCH') return 'YES'
  if (outcome === 'MISMATCH') return 'NO'
  return '—'
}

export function liveOutputCompareYesNoFromEvaluation(
  evaluation: QcResultEvaluation,
  comparisonKey: string,
): LiveCompareResult {
  return outcomeToYesNo(resolvedComparisonOutcome(evaluation, comparisonKey))
}

export function liveOutputCompareYesNo(
  result: QcResult,
  comparisonKey: string,
  params: QcResolutionParams,
): LiveCompareResult {
  return liveOutputCompareYesNoFromEvaluation(liveOutputEvaluation(result, params), comparisonKey)
}

export function liveOutputReason(result: QcResult, params: QcResolutionParams): string {
  return liveOutputEvaluation(result, params).failReason
}

export function liveOutputReasonFromEvaluation(evaluation: QcResultEvaluation): string {
  return evaluation.failReason
}
