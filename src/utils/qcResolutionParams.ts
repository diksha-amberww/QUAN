import type { QcResolutionParams } from '../types/qcResolution'

export function qcResolutionParamsFromRequest(
  request: Partial<QcResolutionParams> | undefined,
): QcResolutionParams | undefined {
  if (!request) return undefined
  const titleSimilarityPercent = Number(request.titleSimilarityPercent)
  const imageSimilarityPercent = Number(request.imageSimilarityPercent)
  if (!Number.isFinite(titleSimilarityPercent) || !Number.isFinite(imageSimilarityPercent)) {
    return undefined
  }
  return {
    titleSimilarityPercent,
    imageSimilarityPercent,
    brandAliases: Array.isArray(request.brandAliases) ? request.brandAliases : [],
  }
}