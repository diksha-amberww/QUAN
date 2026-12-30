import ExcelJS from 'exceljs'
import { buildStandardQcExportMatrix } from './standardQcExportLayout.mjs'

const PASS_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC6EFCE' } }
const FAIL_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC7CE' } }

function autoFitColumns(worksheet, columnCount, rowCount) {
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

export function standardQcExcelFileName(scope, filter, rowCount) {
  const stamp = new Date().toISOString().slice(0, 10)
  return `QC_${scope}_${stamp}_${filter}_${rowCount}rows.xlsx`
}

export async function buildStandardQcExcelBuffer(results, resolution) {
  const { headers, rows } = buildStandardQcExportMatrix(results, resolution)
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