import type { BrandAliasPair } from './brandAlias'
import type { QcThresholdSettings } from './settings'

/** Thresholds + brand aliases used to resolve QC display and export at read time. */
export type QcResolutionParams = QcThresholdSettings & {
  brandAliases: readonly BrandAliasPair[]
}