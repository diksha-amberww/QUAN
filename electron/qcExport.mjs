import { resolvedExportVerdict } from './qc/qcResultEvaluation.mjs'
import { qcResolutionParamsFromRequest } from './qc/qcResolutionParams.mjs'
import {
  buildStandardQcExcelBuffer,
  standardQcExcelFileName,
} from './export/standardQcExcelExport.mjs'

const MISSING_MARKERS = new Set(['—', '-', 'n/a', 'na', 'null', 'undefined'])

const VENDOR_COMPARISON_KEYS = ['pack', 'brand', 'title', 'model', 'upc', 'image']

function isMissingValue(value) {
  const trimmed = (value ?? '').trim()
  if (!trimmed) return true
  const lower = trimmed.toLowerCase()
  if (MISSING_MARKERS.has(lower)) return true
  return lower === 'not available'
}

function isVendorProductNotFound(message) {
  const lower = String(message ?? '').toLowerCase()
  return (
    lower.includes('404') ||
    lower.includes('not found') ||
    lower.includes('product not found')
  )
}

export function isVendor404NoDataExportOmit(result, resolution) {
  if (resolvedExportVerdict(result, resolution) !== 'FAIL') return false
  if (!vendorExtractHasNoRealData(result)) return false
  return isFailDueToVendorNotFound(result)
}

function vendorExtractHasNoRealData(result) {
  const candidates = []
  const raw = result.sourceRawExtract
  if (raw && typeof raw === 'object') {
    for (const key of [
      'packSize',
      'brand',
      'title',
      'modelNumber',
      'upc',
      'imageUrl',
      'image',
    ]) {
      const val = raw[key]
      if (typeof val === 'string') candidates.push(val)
    }
  }
  if (result.sourceImageUrl) candidates.push(result.sourceImageUrl)
  for (const key of VENDOR_COMPARISON_KEYS) {
    const field = (result.comparisons ?? []).find((c) => c.key === key)
    if (field?.sourceValue) candidates.push(field.sourceValue)
  }
  if (candidates.length === 0) return true
  return candidates.every((value) => isMissingValue(value))
}

function isFailDueToVendorNotFound(result) {
  const errField = (result.comparisons ?? []).find((c) => c.key === 'error')
  if (!errField) return false
  const detail = `${errField.targetValue ?? ''} ${errField.sourceValue ?? ''}`
  return isVendorProductNotFound(detail)
}

function excludeVendor404NoDataRows(results, resolution) {
  return results.filter((row) => !isVendor404NoDataExportOmit(row, resolution))
}

export function isQcExportException(result) {
  if (result.identity?.some((field) => isMissingValue(field.value))) return true
  return (result.comparisons ?? []).some(
    (field) => isMissingValue(field.sourceValue) || isMissingValue(field.targetValue),
  )
}

export function filterQcResultsForExport(results, filter, resolution) {
  const exportable = excludeVendor404NoDataRows(results, resolution)
  if (filter === 'all') return exportable
  if (filter === 'pass') {
    return exportable.filter((r) => resolvedExportVerdict(r, resolution) === 'PASS')
  }
  if (filter === 'fail') {
    return exportable.filter((r) => resolvedExportVerdict(r, resolution) === 'FAIL')
  }
  if (filter === 'manual') {
    return exportable.filter((r) => resolvedExportVerdict(r, resolution) === 'MANUAL_REVIEW')
  }
  return exportable.filter((r) => isQcExportException(r))
}

function escapeCsv(value) {
  const str = String(value ?? '')
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`
  return str
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function verdictLabel(verdict) {
  return String(verdict).replace(/_/g, ' ')
}

function rowToCsvLine(result, verdict) {
  const identity = (result.identity ?? []).map((f) => f.value).join(' | ')
  const comparisons = (result.comparisons ?? [])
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

const CSV_HEADER = 'Result ID,Verdict,Identity,Comparisons,Input Tokens,Output Tokens'

export function buildExportCsv(results, resolution) {
  if (!results.length) return `${CSV_HEADER}\n`
  return [
    CSV_HEADER,
    ...results.map((row) => rowToCsvLine(row, resolvedExportVerdict(row, resolution))),
  ].join('\n')
}

export function buildExportSpreadsheetMl(results, resolution) {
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
    const identity = (result.identity ?? []).map((f) => f.value).join(' | ')
    const comparisons = (result.comparisons ?? [])
      .map((c) => `${c.label}: ${c.sourceValue} → ${c.targetValue}`)
      .join(' | ')
    const cells = [
      result.id,
      verdictLabel(resolvedExportVerdict(result, resolution)),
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

export function buildExportFileName({ scope, format, filter, rowCount }) {
  const stamp = new Date().toISOString().slice(0, 10)
  const scopeLabel = scope === 'partial' ? 'Partial' : 'Full'
  const filterLabel = filter === 'all' ? 'all' : filter
  const ext = format === 'csv' ? 'csv' : 'xls'
  return `QC_${scopeLabel}_${stamp}_${filterLabel}_${rowCount}rows.${ext}`
}

export async function runQcExportPipeline(request) {
  const scope = request?.scope
  const format = request?.format
  const filter = request?.filter ?? 'all'
  const results = Array.isArray(request?.results) ? request.results : []
  const batchTotal = typeof request?.batchTotal === 'number' ? request.batchTotal : 0
  const resolution = qcResolutionParamsFromRequest(request?.resolution)

  if (scope !== 'partial' && scope !== 'full') {
    return { ok: false, error: 'Invalid export scope.' }
  }
  if (format !== 'csv' && format !== 'xlsx') {
    return { ok: false, error: 'Invalid export format.' }
  }
  if (scope === 'partial' && results.length === 0) {
    return { ok: false, error: 'No finished QC rows to export yet.' }
  }
  if (scope === 'full') {
    if (batchTotal <= 0) {
      return { ok: false, error: 'Batch total is missing. Run QC from Upload first.' }
    }
    if (results.length < batchTotal) {
      return {
        ok: false,
        error: `Full export unlocks when the batch finishes (${results.length}/${batchTotal} complete).`,
      }
    }
  }

  const filteredRows = filterQcResultsForExport(results, filter, resolution)
  if (filteredRows.length === 0) {
    return { ok: false, error: 'No rows match the current verdict filter.' }
  }

  if (format === 'csv') {
    const fileName = buildExportFileName({
      scope,
      format,
      filter,
      rowCount: filteredRows.length,
    })
    return {
      ok: true,
      fileName,
      content: buildExportCsv(filteredRows, resolution),
      mime: 'text/csv;charset=utf-8',
      encoding: 'utf8',
      rowCount: filteredRows.length,
      format,
      scope,
    }
  }

  const fileName = standardQcExcelFileName(
    scope === 'partial' ? 'Partial' : 'Full',
    filter,
    filteredRows.length,
  )
  const buffer = await buildStandardQcExcelBuffer(filteredRows, resolution)

  return {
    ok: true,
    fileName,
    buffer,
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    rowCount: filteredRows.length,
    format,
    scope,
  }
}
