import type { QcResult, QcVerdict } from '../types/qc'
import type { QcResolutionParams } from '../types/qcResolution'
import { isVendorProductNotFound } from './vendorScrapeErrors'
import { resolveQcResultEvaluation } from './qcThresholdComparison'

export type ExportVerdictFilter = 'all' | 'pass' | 'fail' | 'manual' | 'exceptions'

export type ExportVerdictCounts = {
  all: number
  pass: number
  fail: number
  manual: number
  exceptions: number
}

function escapeCsv(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const MISSING_MARKERS = new Set(['—', '-', 'n/a', 'na', 'null', 'undefined'])

const VENDOR_COMPARISON_KEYS = ['pack', 'brand', 'title', 'model', 'upc', 'image'] as const

function isMissingValue(value: string | undefined): boolean {
  const trimmed = (value ?? '').trim()
  if (!trimmed) return true
  const lower = trimmed.toLowerCase()
  if (MISSING_MARKERS.has(lower)) return true
  return lower === 'not available'
}

/** Vendor scrape 404 / not_found rows with no extract — omitted from every Excel/CSV export. */
export function isVendor404NoDataExportOmit(
  result: QcResult,
  params: QcResolutionParams,
): boolean {
  if (resolvedExportVerdict(result, params) !== 'FAIL') return false
  if (!vendorExtractHasNoRealData(result)) return false
  return isFailDueToVendorNotFound(result)
}

function vendorExtractHasNoRealData(result: QcResult): boolean {
  const candidates: string[] = []

  const raw = result.sourceRawExtract
  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>
    for (const key of [
      'packSize',
      'brand',
      'title',
      'modelNumber',
      'upc',
      'imageUrl',
      'image',
    ]) {
      const val = record[key]
      if (typeof val === 'string') candidates.push(val)
    }
  }

  if (result.sourceImageUrl) candidates.push(result.sourceImageUrl)

  for (const key of VENDOR_COMPARISON_KEYS) {
    const field = result.comparisons.find((c) => c.key === key)
    if (field?.sourceValue) candidates.push(field.sourceValue)
  }

  if (candidates.length === 0) return true
  return candidates.every((value) => isMissingValue(value))
}

function isFailDueToVendorNotFound(result: QcResult): boolean {
  const errField = result.comparisons.find((c) => c.key === 'error')
  if (!errField) return false
  const detail = `${errField.targetValue ?? ''} ${errField.sourceValue ?? ''}`
  return isVendorProductNotFound(detail)
}

function excludeVendor404NoDataRows(
  results: QcResult[],
  params: QcResolutionParams,
): QcResult[] {
  return results.filter((row) => !isVendor404NoDataExportOmit(row, params))
}

/** Rows with missing scrape/compare fields (data gaps), distinct from verdict-based manual review. */
export function isQcExportException(result: QcResult): boolean {
  if (result.identity.some((field) => isMissingValue(field.value))) return true
  return result.comparisons.some(
    (field) => isMissingValue(field.sourceValue) || isMissingValue(field.targetValue),
  )
}

export function resolvedExportVerdict(result: QcResult, params: QcResolutionParams): QcVerdict {
  return resolveQcResultEvaluation(result, params, { brandAliases: params.brandAliases }).verdict
}

export function countExportVerdicts(
  results: QcResult[],
  params: QcResolutionParams,
): ExportVerdictCounts {
  const exportable = excludeVendor404NoDataRows(results, params)
  let pass = 0
  let fail = 0
  let manual = 0
  let exceptions = 0
  for (const row of exportable) {
    const verdict = resolvedExportVerdict(row, params)
    if (verdict === 'PASS') pass++
    else if (verdict === 'FAIL') fail++
    else if (verdict === 'MANUAL_REVIEW') manual++
    if (isQcExportException(row)) exceptions++
  }
  return { all: exportable.length, pass, fail, manual, exceptions }
}

export function filterQcResultsForExport(
  results: QcResult[],
  filter: ExportVerdictFilter,
  params: QcResolutionParams,
): QcResult[] {
  const exportable = excludeVendor404NoDataRows(results, params)
  if (filter === 'all') return exportable
  if (filter === 'pass') {
    return exportable.filter((r) => resolvedExportVerdict(r, params) === 'PASS')
  }
  if (filter === 'fail') {
    return exportable.filter((r) => resolvedExportVerdict(r, params) === 'FAIL')
  }
  if (filter === 'manual') {
    return exportable.filter((r) => resolvedExportVerdict(r, params) === 'MANUAL_REVIEW')
  }
  return exportable.filter((r) => isQcExportException(r))
}

function rowToCsvLine(result: QcResult, verdict: QcVerdict): string {
  const identity = result.identity.map((f) => f.value).join(' | ')
  const comparisons = result.comparisons
    .map((c) => `${c.label}: ${c.sourceValue} → ${c.targetValue}`)
    .join(' | ')
  return [
    escapeCsv(result.id),
    escapeCsv(verdict),
    escapeCsv(identity),
    escapeCsv(comparisons),
    String(result.inputTokens ?? 0),
    String(result.outputTokens ?? 0),
  ].join(',')
}

const CSV_HEADER =
  'Result ID,Verdict,Identity,Comparisons,Input Tokens,Output Tokens'

export function buildExportCsv(results: QcResult[], params: QcResolutionParams): string {
  if (results.length === 0) return `${CSV_HEADER}\n`
  return [
    CSV_HEADER,
    ...results.map((row) => rowToCsvLine(row, resolvedExportVerdict(row, params))),
  ].join('\n')
}

export function buildPartialExportCsv(completed: QcResult[], params: QcResolutionParams): string {
  return buildExportCsv(completed, params)
}

export function buildFullExportCsv(
  completed: QcResult[],
  total: number,
  params: QcResolutionParams,
): string | null {
  if (total <= 0 || completed.length < total) return null
  return buildPartialExportCsv(completed, params)
}

function verdictLabel(verdict: QcVerdict): string {
  return verdict.replace(/_/g, ' ')
}

export function buildExportSpreadsheetMl(results: QcResult[], params: QcResolutionParams): string {
  const headerCells = [
    'Result ID',
    'Verdict',
    'Identity',
    'Comparisons',
    'Input Tokens',
    'Output Tokens',
  ]
    .map((cell) => `<Cell><Data ss:Type="String">${escapeXml(cell)}</Data></Cell>`)
    .join('')

  const dataRows = results.map((result) => {
    const identity = result.identity.map((f) => f.value).join(' | ')
    const comparisons = result.comparisons
      .map((c) => `${c.label}: ${c.sourceValue} → ${c.targetValue}`)
      .join(' | ')
    const cells = [
      result.id,
      verdictLabel(resolvedExportVerdict(result, params)),
      identity,
      comparisons,
      String(result.inputTokens ?? 0),
      String(result.outputTokens ?? 0),
    ]
      .map((cell) => `<Cell><Data ss:Type="String">${escapeXml(cell)}</Data></Cell>`)
      .join('')
    return `<Row>${cells}</Row>`
  })

  const headerRow = `<Row>${headerCells}</Row>`

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="QC Export">
  <Table>
   ${headerRow}
   ${dataRows.join('\n   ')}
  </Table>
 </Worksheet>
</Workbook>`
}

export function downloadExportFile(filename: string, content: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
