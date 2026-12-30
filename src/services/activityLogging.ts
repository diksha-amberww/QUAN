import type { AppendLogInput } from '../types/log'
import type { NavItemKey } from '../components/layout/AppSidebar'
import type { CustomExportDraft } from '../utils/customExportDraft'

type AppendLog = (input: AppendLogInput) => void

export const NAV_SECTION_LABELS: Record<NavItemKey, string> = {
  upload: 'Upload',
  live: 'Live output',
  export: 'Export',
  exportCustomize: 'Export customization',
  logs: 'Logs',
  sandbox: 'Sandbox',
  costs: 'AI costs',
  credentials: 'Credentials',
  settings: 'Settings',
  brandAlias: 'Brand filter',
  bitrix24: 'Bitrix24',
}

export function logSectionOpened(appendLog: AppendLog, section: string) {
  appendLog({
    category: 'INFO',
    message: 'Section opened',
    detail: section,
  })
}

export function logAppearanceChange(appendLog: AppendLog, detail: string) {
  appendLog({
    category: 'SETTINGS',
    message: 'Appearance updated',
    detail,
  })
}

export function logBrandAliasListUpdated(appendLog: AppendLog, pairCount: number, detail?: string) {
  appendLog({
    category: 'SETTINGS',
    message: 'Brand alias list updated',
    detail: detail ?? `${pairCount} pair(s) saved`,
  })
}

export function logInputFieldsSaved(appendLog: AppendLog, section: string, fieldLabels: string[]) {
  appendLog({
    category: 'SYSTEM',
    message: `${section}: input fields saved`,
    detail: fieldLabels.join(' · ') || '—',
  })
}

export function logUploadModeChanged(appendLog: AppendLog, mode: 'paste' | 'file') {
  appendLog({
    category: 'SYSTEM',
    message: 'Upload input mode changed',
    detail: mode === 'paste' ? 'Paste' : 'File upload',
  })
}

export function logUploadFileSelected(appendLog: AppendLog, name: string, sizeBytes: number) {
  const kb = Math.max(1, Math.round(sizeBytes / 1024))
  appendLog({
    category: 'SYSTEM',
    message: 'Upload file selected',
    detail: `${name} · ${kb} KB`,
  })
}

export function describeExportDraftPatch(patch: Partial<CustomExportDraft>): string {
  const parts: string[] = []
  if (patch.verdictFilter !== undefined) {
    parts.push(`verdict filter: ${patch.verdictFilter}`)
  }
  if (patch.includeSummarySheet !== undefined) {
    parts.push(`summary sheet: ${patch.includeSummarySheet ? 'ON' : 'OFF'}`)
  }
  if (patch.optionalOrder !== undefined) {
    parts.push('column order updated')
  }
  if (patch.optionalEnabled !== undefined) {
    parts.push('optional columns updated')
  }
  return parts.length > 0 ? parts.join(' · ') : 'layout updated'
}

export function logExportCustomizationUpdated(appendLog: AppendLog, detail: string) {
  appendLog({
    category: 'SYSTEM',
    message: 'Export customization updated',
    detail,
  })
}

export function logExportOptionalColumnToggled(
  appendLog: AppendLog,
  columnLabel: string,
  enabled: boolean,
) {
  appendLog({
    category: 'SYSTEM',
    message: 'Export column toggled',
    detail: `${columnLabel}: ${enabled ? 'ON' : 'OFF'}`,
  })
}

export function logExportOptionalColumnMoved(appendLog: AppendLog, columnLabel: string, direction: 'up' | 'down') {
  appendLog({
    category: 'SYSTEM',
    message: 'Export column reordered',
    detail: `${columnLabel} moved ${direction}`,
  })
}

export function logAiUsageReset(appendLog: AppendLog, scope: 'batch metrics' | 'lifetime totals') {
  appendLog({
    category: 'SYSTEM',
    message: 'AI usage cleared',
    detail: scope,
  })
}

export function logLiveOutputDetailOpened(appendLog: AppendLog, identity: string) {
  appendLog({
    category: 'INFO',
    message: 'QC result detail opened',
    detail: identity,
  })
}

export function logExportVerdictFilterChanged(appendLog: AppendLog, filter: string, panel: string) {
  appendLog({
    category: 'SYSTEM',
    message: 'Export verdict filter changed',
    detail: `${panel}: ${filter}`,
  })
}