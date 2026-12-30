export function qcResolutionParamsFromRequest(request) {
  if (!request || typeof request !== 'object') return undefined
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