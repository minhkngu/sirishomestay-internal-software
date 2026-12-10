import { asc, eq, inArray, or } from 'drizzle-orm'
import { hrEmployees, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, assertCanView, can, maskId, NotFoundError, type AccessContext } from '@/domain/access'
import { addDays } from '@/domain/dates'
import { isForeignKeyViolation } from '@/lib/db-errors'
import { parseInput } from '@/lib/zod-errors'
import { recordAudit } from '@/modules/platform'
import { lockPayroll } from '@/modules/hr-core'
import { ValidationError } from '@/domain/errors'
import { employeeSchema } from './schemas'

export type EmployeeDetail = typeof hrEmployees.$inferSelect
export type EmployeeSummary = Omit<EmployeeDetail, 'bankAccount'> & { bankAccountMasked: string }

export function employeeSummary(row: EmployeeDetail): EmployeeSummary {
  const { bankAccount, ...rest } = row
  return { ...rest, bankAccountMasked: maskId(bankAccount) }
}

export async function listEmployees(db: DB, ctx: AccessContext): Promise<EmployeeSummary[]> {
  assertCanView(ctx, 'hr')
  return (await db.select().from(hrEmployees).orderBy(asc(hrEmployees.fullName))).map(employeeSummary)
}
export type EmployeeOption = Pick<EmployeeDetail, 'id' | 'fullName' | 'group' | 'startDate' | 'endDate'>
/** Chỉ trả thông tin cần để chọn nhân viên, không trả hồ sơ hay ngân hàng. */
export async function listEmployeeOptions(
  db: DB,
  ctx: AccessContext,
  purpose: 'hr_schedule' | 'hr_attendance' | 'hr_payroll',
): Promise<EmployeeOption[]> {
  assertCanView(ctx, purpose)
  return db
    .select({
      id: hrEmployees.id,
      fullName: hrEmployees.fullName,
      group: hrEmployees.group,
      startDate: hrEmployees.startDate,
      endDate: hrEmployees.endDate,
    })
    .from(hrEmployees)
    .orderBy(asc(hrEmployees.fullName))
}
export async function getEmployee(db: DB, ctx: AccessContext, employeeId: string): Promise<EmployeeDetail> {
  assertCanView(ctx, 'hr')
  const [row] = await db.select().from(hrEmployees).where(eq(hrEmployees.id, employeeId))
  if (!row) throw new NotFoundError()
  if (!can(ctx, 'hr') && !can(ctx, 'hr_payroll')) {
    return { ...row, bankAccount: maskId(row.bankAccount) }
  }
  return row
}
export async function getMyEmployeeId(db: DB, ctx: AccessContext): Promise<string | null> {
  const [row] = await db
    .select({ id: hrEmployees.id })
    .from(hrEmployees)
    .where(eq(hrEmployees.userProfileId, ctx.userId))
  return row?.id ?? null
}
/** Thông tin tối thiểu của hồ sơ gắn với phiên hiện tại. */
export async function getMyEmployee(db: DB, ctx: AccessContext) {
  const [row] = await db
    .select({
      id: hrEmployees.id,
      fullName: hrEmployees.fullName,
      group: hrEmployees.group,
      startDate: hrEmployees.startDate,
      endDate: hrEmployees.endDate,
    })
    .from(hrEmployees)
    .where(eq(hrEmployees.userProfileId, ctx.userId))
    .limit(1)
  return row ?? null
}
export async function saveEmployee(db: DB, ctx: AccessContext, input: unknown): Promise<EmployeeSummary> {
  assertCan(ctx, 'hr')
  const { id, ...data } = parseInput(employeeSchema, input)
  return db.transaction(async (tx) => {
    await lockPayroll(tx)
    const [before] = id ? await tx.select().from(hrEmployees).where(eq(hrEmployees.id, id)) : []
    if (id && !before) throw new NotFoundError()
    if (!before) await lockPayroll(tx, data.startDate.slice(0, 7))
    else {
      const affected: string[] = []
      if (before.group !== data.group || before.startDate !== data.startDate)
        affected.push(before.startDate < data.startDate ? before.startDate : data.startDate)
      if (before.endDate !== data.endDate) {
        const ends = [before.endDate, data.endDate].filter((date): date is string => date !== null).sort()
        if (ends[0]) affected.push(addDays(ends[0], 1))
      }
      if (affected.length) await lockPayroll(tx, affected.sort()[0].slice(0, 7))
    }
    const [row] = id
      ? await tx
          .update(hrEmployees)
          .set({ ...data, updatedAt: new Date() })
          .where(eq(hrEmployees.id, id))
          .returning()
      : await tx.insert(hrEmployees).values(data).returning()
    await recordAudit(tx, ctx, {
      action: id ? 'update' : 'create',
      entity: 'hr_employee',
      entityId: row.id,
      summary: `${id ? 'Sửa' : 'Thêm'} hồ sơ nhân sự ${row.fullName}`,
      before: before
        ? {
            id: before.id,
            fullName: before.fullName,
            group: before.group,
            startDate: before.startDate,
            endDate: before.endDate,
          }
        : undefined,
      after: { id: row.id, fullName: row.fullName, group: row.group, startDate: row.startDate, endDate: row.endDate },
    })
    return employeeSummary(row)
  })
}

export async function listEmployeeAccounts(db: DB, ctx: AccessContext) {
  assertCan(ctx, 'hr')
  return db
    .select({ id: userProfiles.id, fullName: userProfiles.fullName, email: userProfiles.email })
    .from(userProfiles)
    .orderBy(asc(userProfiles.fullName))
}

/** Chỉ xoá hồ sơ chưa phát sinh gì (nhập nhầm); người đã có dữ liệu thì nhập ngày nghỉ việc. */
export async function deleteEmployee(db: DB, ctx: AccessContext, id: string): Promise<void> {
  assertCan(ctx, 'hr')
  await db.transaction(async (tx) => {
    await lockPayroll(tx)
    const [before] = await tx.select().from(hrEmployees).where(eq(hrEmployees.id, id))
    if (!before) throw new NotFoundError()
    await lockPayroll(tx, before.startDate.slice(0, 7))
    try {
      await tx.transaction(async (inner) => {
        await inner.delete(hrEmployees).where(eq(hrEmployees.id, id))
      })
    } catch (e) {
      if (isForeignKeyViolation(e))
        throw new ValidationError('Nhân viên đã có dữ liệu nên không xoá được; hãy nhập ngày nghỉ việc')
      throw e
    }
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'hr_employee',
      entityId: id,
      summary: `Xoá hồ sơ nhân sự ${before.fullName}`,
      before: { id, fullName: before.fullName, group: before.group, startDate: before.startDate },
    })
  })
}

export type EmployeeBankInfo = Pick<
  EmployeeDetail,
  'id' | 'userProfileId' | 'fullName' | 'bankName' | 'bankAccount' | 'bankAccountName'
>

/**
 * Tài khoản nhận tiền của nhân viên theo mã hồ sơ hoặc tài khoản đăng nhập.
 * Không kiểm quyền: nơi gọi tự quyết ai được thấy (phiếu thanh toán hoàn ứng).
 */
export async function listEmployeeBankInfo(
  db: DB,
  by: { employeeIds: string[]; userIds: string[] },
): Promise<EmployeeBankInfo[]> {
  const wanted = [
    by.employeeIds.length ? inArray(hrEmployees.id, by.employeeIds) : undefined,
    by.userIds.length ? inArray(hrEmployees.userProfileId, by.userIds) : undefined,
  ].filter((value) => value !== undefined)
  if (!wanted.length) return []
  return db
    .select({
      id: hrEmployees.id,
      userProfileId: hrEmployees.userProfileId,
      fullName: hrEmployees.fullName,
      bankName: hrEmployees.bankName,
      bankAccount: hrEmployees.bankAccount,
      bankAccountName: hrEmployees.bankAccountName,
    })
    .from(hrEmployees)
    .where(or(...wanted))
}
