import type { QcExportRequest, QcExportResponse } from '../../types/qcExport'
import {
  buildExportCsv,
  downloadExportFile,
  filterQcResultsForExport,
} from '../../utils/qcExport'
import {
  downloadStandardQcExcel,
  standardQcExcelFileName,
} from './standardQcExcelExport'

function buildExportFileName(
  scope: QcExportRequest['scope'],
  format: QcExportRequest['format'],
  filter: QcExportRequest['filter'],
  rowCount: number,
): string {
  const stamp = new Date().toISOString().slice(0, 10)
  const scopeLabel = scope === 'partial' ? 'Partial' : 'Full'
  const filterLabel = filter === 'all' ? 'all' : filter
  const ext = format === 'csv' ? 'csv' : 'xls'
  return `QC_${scopeLabel}_${stamp}_${filterLabel}_${rowCount}rows.${ext}`
}

/** In-process export (web / dev) — same validation and file content as the Electron main process. */
export async function exportQcBatchInProcess(request: QcExportRequest): Promise<QcExportResponse> {
  const { scope, format, filter, results, batchTotal, resolution } = request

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
    const csvFileName = buildExportFileName(scope, format, filter, filteredRows.length)
    const csv = buildExportCsv(filteredRows, resolution)
    downloadExportFile(csvFileName, csv)
    return {
      ok: true,
      fileName: csvFileName,
      rowCount: filteredRows.length,
      format,
      scope,
    }
  } else {
    const fileName = standardQcExcelFileName(
      scope === 'partial' ? 'Partial' : 'Full',
      filter,
      filteredRows.length,
    )
    await downloadStandardQcExcel(filteredRows, resolution, fileName)
    return {
      ok: true,
      fileName,
      rowCount: filteredRows.length,
      format,
      scope,
    }
  }
}
