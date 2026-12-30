import ExcelJS from 'exceljs'
import type { QcResult } from '../../types/qc'
import type { QcResolutionParams } from '../../types/qcResolution'
import { buildStandardQcExportMatrix } from '../../utils/standardQcExportLayout'
const PASS_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFC6EFCE' },
}
const FAIL_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFFFC7CE' },
}

function autoFitColumns(worksheet: ExcelJS.Worksheet, columnCount: number, rowCount: number) {
  for (let col = 1; col <= columnCount; col++) {
    let maxLen = 12
    for (let row = 1; row <= rowCount; row++) {
      const cell = worksheet.getCell(row, col)
      const text = cell.value == null ? '' : String(cell.value)
      maxLen = Math.max(maxLen, Math.min(text.length + 2, 72))
    }
    worksheet.getColumn(col).width = maxLen
  }
}

export async function buildStandardQcExcelBuffer(
  results: QcResult[],
  params: QcResolutionParams,
): Promise<ArrayBuffer> {
  const { headers, rows } = buildStandardQcExportMatrix(results, params)
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'QC Tool'
  workbook.created = new Date()

  const sheet = workbook.addWorksheet('QC Export', {
    views: [{ state: 'frozen', ySplit: 1 }],
  })

  const headerRow = sheet.addRow(headers)
  headerRow.eachCell((cell) => {
    cell.font = { bold: true }
  })

  const verdictCol = headers.indexOf('VERDICT') + 1

  for (const values of rows) {
    const row = sheet.addRow(values)
    if (verdictCol > 0) {
      const cell = row.getCell(verdictCol)
      const label = String(cell.value ?? '').toUpperCase()
      if (label === 'PASS') cell.fill = PASS_FILL
      else if (label === 'FAIL') cell.fill = FAIL_FILL
    }
  }

  autoFitColumns(sheet, headers.length, rows.length + 1)

  return workbook.xlsx.writeBuffer()
}

export async function downloadStandardQcExcel(
  results: QcResult[],
  params: QcResolutionParams,
  fileName: string,
): Promise<void> {
  const buffer = await buildStandardQcExcelBuffer(results, params)
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`
  anchor.click()
  URL.revokeObjectURL(url)
}

export function standardQcExcelFileName(scope: string, filter: string, rowCount: number): string {
  const stamp = new Date().toISOString().slice(0, 10)
  return `QC_${scope}_${stamp}_${filter}_${rowCount}rows.xlsx`
}