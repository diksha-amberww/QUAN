import { useMemo } from 'react'
import { useBrandAliases } from '../context/BrandAliasContext'
import { useSettings } from '../context/SettingsContext'
import type { QcResult } from '../types/qc'
import type { QcResolutionParams } from '../types/qcResolution'
import {
  resolveQcResultEvaluation,
  type QcResultEvaluation,
} from '../utils/qcThresholdComparison'

export function useQcResolutionParams(): QcResolutionParams {
  const { settings } = useSettings()
  const { aliasPairs } = useBrandAliases()
  return useMemo(
    () => ({
      titleSimilarityPercent: settings.titleSimilarityPercent,
      imageSimilarityPercent: settings.imageSimilarityPercent,
      brandAliases: aliasPairs,
    }),
    [settings.titleSimilarityPercent, settings.imageSimilarityPercent, aliasPairs],
  )
}

export function useQcResultEvaluation(result: QcResult | null): QcResultEvaluation | null {
  const params = useQcResolutionParams()
  return useMemo(() => {
    if (!result) return null
    return resolveQcResultEvaluation(result, params, { brandAliases: params.brandAliases })
  }, [result, params])
}

export function evaluateQcResult(result: QcResult, params: QcResolutionParams): QcResultEvaluation {
  return resolveQcResultEvaluation(result, params, { brandAliases: params.brandAliases })
}

export function useQcResultEvaluations(results: readonly QcResult[]): QcResultEvaluation[] {
  const params = useQcResolutionParams()
  return useMemo(
    () =>
      results.map((row) =>
        resolveQcResultEvaluation(row, params, { brandAliases: params.brandAliases }),
      ),
    [results, params],
  )
}