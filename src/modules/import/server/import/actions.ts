'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { db } from '@/db/client'
import { assertCan } from '@/domain/access'
import { getAccessContext } from '@/modules/platform'
import { toActionResult } from '@/lib/action-result'
import { ValidationError } from '@/domain/errors'
import { buildTemplateWorkbook, parseWorkbook, type ParsedSheet } from '@/lib/excel'
import { findImportConflicts, findMissingFacilities, runImport } from './run'
import { IMPORT_TARGETS, templateColumns, type ImportTarget } from '../../domain/targets'
import { previewOpsRows } from './ops'
import { OPS_TARGETS, validateRows, type ImportError, type NormalizedRow, type OpsTarget } from './validate'

const MAX_FILE_BYTES = 10 * 1024 * 1024
const MAX_ROWS = 5000

export async function parseWorkbookAction(formData: FormData) {
  const ctx = await getAccessContext()
  return toActionResult(async (): Promise<{ sheets: ParsedSheet[] }> => {
    assertCan(ctx, 'import')
    const file = formData.get('file')
    if (!(file instanceof File)) throw new ValidationError('Chọn một file .xlsx')
    if (file.size > MAX_FILE_BYTES) throw new ValidationError('File quá lớn (tối đa 10MB)')
    if (!file.name.toLowerCase().endsWith('.xlsx')) throw new ValidationError('Chỉ nhận file .xlsx')
    let parsed
    try {
      parsed = await parseWorkbook(await file.arrayBuffer(), { maxRows: MAX_ROWS })
    } catch {
      throw new ValidationError('Không đọc được file Excel')
    }
    for (const s of parsed.sheets)
      if (s.rows.length > MAX_ROWS) throw new ValidationError(`Sheet "${s.name}" có quá ${MAX_ROWS} dòng`)
    return parsed
  })
}

const importPayloadSchema = z.object({
  target: z.enum(Object.keys(IMPORT_TARGETS) as [ImportTarget, ...ImportTarget[]]),
  rows: z.array(z.record(z.string(), z.unknown())).max(MAX_ROWS, `Tối đa ${MAX_ROWS} dòng`),
  mapping: z.record(z.string(), z.string().nullable()),
  sheetName: z.string().max(200).optional(),
})

type Payload = z.infer<typeof importPayloadSchema>

async function validateServerSide(ctx: Awaited<ReturnType<typeof getAccessContext>>, raw: unknown) {
  assertCan(ctx, 'import')
  const parsed = importPayloadSchema.safeParse(raw)
  if (!parsed.success) throw new ValidationError(parsed.error.issues[0].message)
  const p = parsed.data
  const { valid, errors } = validateRows(p.target, p.rows, p.mapping)
  const missing = await findMissingFacilities(db, ctx, valid)
  const missingRows = new Set(missing.map((m) => m.row))
  const present = valid.filter((v) => !missingRows.has(v.row))
  const conflicts = (OPS_TARGETS as string[]).includes(p.target)
    ? (await previewOpsRows(db, ctx, present as Extract<NormalizedRow, { target: OpsTarget }>[])).errors
    : await findImportConflicts(db, ctx, present)
  const badRows = new Set(conflicts.map((m) => m.row))
  return {
    target: p.target,
    valid: present.filter((v) => !badRows.has(v.row)),
    errors: [...errors, ...missing, ...conflicts]
      .map((e) => (p.sheetName ? { ...e, sheet: p.sheetName } : e))
      .sort((a, b) => a.row - b.row),
  }
}

export async function previewImportAction(p: Payload) {
  const ctx = await getAccessContext()
  return toActionResult(async (): Promise<{ validCount: number; errors: ImportError[] }> => {
    const { valid, errors } = await validateServerSide(ctx, p)
    return { validCount: valid.length, errors }
  })
}

export async function runImportAction(p: Payload) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const { target, valid } = await validateServerSide(ctx, p)
    const r = await runImport(db, ctx, target, valid)
    revalidatePath('/', 'layout')
    return r
  })
}

/** Tải file mẫu: tiêu đề cột đúng tên gợi ý ghép cột, kèm một dòng ví dụ. */
export async function sampleWorkbookAction(target: ImportTarget) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    assertCan(ctx, 'import')
    if (!(target in IMPORT_TARGETS)) throw new ValidationError('Loại dữ liệu không hợp lệ')
    const { headers, example } = templateColumns(target)
    const buf = await buildTemplateWorkbook(IMPORT_TARGETS[target].label, headers, example)
    return { base64: Buffer.from(buf).toString('base64'), name: `mau-${target}.xlsx` }
  })
}
