import ExcelJS from 'exceljs'

export type ParsedSheet = { name: string; headers: string[]; rows: Record<string, unknown>[] }

function cellValue(v: ExcelJS.CellValue): unknown {
  if (v === null || v === undefined) return null
  if (v instanceof Date) return v
  if (typeof v === 'object') {
    if ('result' in v) return cellValue(v.result as ExcelJS.CellValue)
    if ('richText' in v) return v.richText.map((t) => t.text).join('')
    if ('text' in v) return String((v as { text: unknown }).text)
    if ('error' in v) return null
  }
  return v
}

/** Đọc .xlsx: dòng đầu là tiêu đề; bỏ dòng trống; mỗi dòng mang `__row` = số dòng trong Excel. */
export async function parseWorkbook(
  buf: ArrayBuffer,
  options?: { maxRows?: number },
): Promise<{ sheets: ParsedSheet[] }> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf)
  const sheets: ParsedSheet[] = []
  for (const ws of wb.worksheets) {
    const headerRow = ws.getRow(1)
    const headers: string[] = []
    headerRow.eachCell({ includeEmpty: false }, (cell, col) => {
      const text = String(cellValue(cell.value) ?? '').trim()
      if (text) headers[col - 1] = text
    })
    const rows: Record<string, unknown>[] = []
    let exceeded = false
    ws.eachRow({ includeEmpty: false }, (row, r) => {
      if (r < 2 || exceeded) return
      const rec: Record<string, unknown> = { __row: r }
      let any = false
      headers.forEach((h, i) => {
        if (!h) return
        const v = cellValue(row.getCell(i + 1).value)
        if (v !== null && !(typeof v === 'string' && v.trim() === '')) any = true
        rec[h] = v
      })
      if (any) {
        rows.push(rec)
        if (options?.maxRows && rows.length > options.maxRows) {
          exceeded = true
        }
      }
    })
    sheets.push({ name: ws.name, headers: headers.filter(Boolean), rows })
  }
  return { sheets }
}

const FORMULA_PREFIX_RE = /^[=+\-@]/
function sanitizeExcelRow(row: string[]): string[] {
  return row.map((v) => (FORMULA_PREFIX_RE.test(v) ? `'${v}` : v))
}

/** File mẫu cho nút "Tải file mẫu": dòng 1 là tiêu đề các cột, dòng 2 là ví dụ. */
export async function buildTemplateWorkbook(
  sheetName: string,
  headers: string[],
  example: string[],
  /** Các dòng điền sẵn, nằm sau dòng ví dụ (nếu có). */
  extraRows: string[][] = [],
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(sheetName.slice(0, 30))
  ws.addRow(headers)
  if (example.length) ws.addRow(sanitizeExcelRow(example))
  for (const row of extraRows) ws.addRow(sanitizeExcelRow(row))
  ws.getRow(1).font = { bold: true }
  headers.forEach((_, i) => {
    ws.getColumn(i + 1).width = 22
  })
  const buf = new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer)
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer
}
