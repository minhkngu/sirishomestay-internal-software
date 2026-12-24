import type { DB } from '@/db/client'
import { seesAllFacilities, type AccessContext } from '@/domain/access'
import { formatDateVN, todayVN } from '@/domain/dates'
import { NotFoundError, ForbiddenError, ValidationError } from '@/domain/errors'
import { getIncident } from '@/modules/leasing'
import { listPayableLogs } from '@/modules/maintenance'
import { listPurchases } from '@/modules/purchasing'
import { listUnreimbursedAdvances } from '@/modules/short-term'
import {
  canBeLump,
  canReduceTotal,
  payableAmounts,
  requestTotal,
  canHandleInternal,
  groupOf,
  adjustmentText,
  comparablePrice,
  facilityIdsOf,
  groupLabels,
  oldPriceOf,
  refundTitle,
  samePayee,
  type Adjustment,
  type Payee,
  type RequestData,
  type RequestLine,
} from '../../domain/payment-request'
import type { LineInput, requestInput } from './schemas'
import { advancerPayee, bankInfoFor } from './sources'

type Parsed = ReturnType<typeof requestInput.parse>

export type RequestDraft = {
  facilityId: string | null
  title: string
  note: string
  amount: number
  payee: string
  data: RequestData
  /** Khoản gốc phiếu giữ chỗ. */
  sourceKeys: string[]
  /** Mô tả các khoản vừa điều chỉnh giá, ghi vào lịch sử phiếu. */
  adjusted: string[]
}

const fail = (message: string) => new ValidationError(message, { lines: message })

type Built = Omit<RequestLine, 'type' | 'payee' | 'adjustment'> & {
  key: string | null
  payee: Payee
  /** Giá ghi ở khoản gốc; null khi không có. */
  price: number | null
}

const SOURCE_KEYS = {
  incident: 'incident',
  maintenance: 'maintenance_log',
  purchase: 'purchase',
  advance: 'cash',
} as const

const once = <T>(load: () => Promise<T>) => {
  let result: Promise<T> | undefined
  return () => (result ??= load())
}

/** Danh sách dùng chung cho mọi khoản trong đợt, mỗi loại chỉ đọc một lần và chỉ khi cần. */
function lookupsFor(db: DB, ctx: AccessContext) {
  const advances = once(() => listUnreimbursedAdvances(db, ctx))
  return {
    advances,
    advancerBanks: once(async () => bankInfoFor(db, await advances())),
    logs: once(() => listPayableLogs(db, ctx)),
    purchases: once(() => listPurchases(db, ctx)),
  }
}

/** Đọc khoản gốc, kiểm quyền và lấy nội dung của một khoản. Người nhận do người lập nhập được ưu tiên. */
async function buildLine(
  db: DB,
  ctx: AccessContext,
  input: LineInput,
  lookups: ReturnType<typeof lookupsFor>,
  lump: boolean,
): Promise<Built> {
  const base = {
    sourceId: null,
    roomId: null,
    purchaseKind: null,
    refundKind: null,
    key: null,
    price: null,
    date: null,
    payee: input.payee,
  }
  const amount = () => {
    // Phiếu chỉ có tổng: khoản chỉ liệt kê, tiền nằm ở tổng của phiếu.
    if (lump) return 0
    if (!input.amount) throw fail('Mỗi khoản cần có số tiền')
    return input.amount
  }
  const sourceId = () => {
    if (!input.sourceId) throw fail('Thiếu khoản gốc, hãy chọn lại')
    return input.sourceId
  }
  const keyed = (type: keyof typeof SOURCE_KEYS) => ({
    sourceId: sourceId(),
    key: `${SOURCE_KEYS[type]}:${sourceId()}`,
  })

  if (input.type === 'incident') {
    const incident = await getIncident(db, ctx, sourceId()).catch((error) => {
      if (error instanceof NotFoundError) throw fail('Không mở được sự cố trong phiếu: bạn chưa có tên trong sự cố đó')
      throw error
    })
    return {
      ...base,
      ...keyed('incident'),
      facilityId: incident.facilityId,
      roomId: incident.roomId,
      date: todayVN(incident.createdAt),
      title: `Sự cố: ${incident.title}`,
      amount: amount(),
      price: incident.cost,
    }
  }

  if (input.type === 'maintenance') {
    const log = (await lookups.logs()).find((l) => l.id === sourceId())
    if (!log) throw fail('Không tìm thấy lần bảo trì')
    return {
      ...base,
      ...keyed('maintenance'),
      facilityId: log.facilityId,
      date: log.doneOn,
      title: `Bảo trì: ${log.jobName} (${formatDateVN(log.doneOn)})`,
      amount: amount(),
      price: log.cost,
    }
  }

  if (input.type === 'purchase') {
    const item = (await lookups.purchases()).find((p) => p.id === sourceId())
    if (!item) throw fail('Không tìm thấy lô mua hàng')
    const part = input.purchaseKind === 'deposit' ? 'đặt cọc' : 'thanh toán'
    return {
      ...base,
      ...keyed('purchase'),
      facilityId: item.facilityId,
      purchaseKind: input.purchaseKind,
      date: item.receivedOn,
      title: `Mua hàng ${item.code} · ${item.name} (${part})`,
      amount: amount(),
      price: item.summary.remaining,
    }
  }

  if (input.type === 'advance') {
    const advance = (await lookups.advances()).find((a) => a.id === sourceId())
    if (!advance) throw fail('Có khoản ứng đã được hoàn hoặc không còn')
    const known = advancerPayee(advance, await lookups.advancerBanks())
    return {
      ...base,
      ...keyed('advance'),
      facilityId: advance.facilityId,
      date: advance.occurredOn,
      title: `Hoàn ứng: ${advance.note || 'Khoản ứng'} (${formatDateVN(advance.occurredOn)})`,
      amount: advance.amount,
      // Người nhận luôn là người đã ứng; số tài khoản nhập tay chỉ dùng khi hồ sơ chưa có.
      payee: known.bankAccount ? { ...known, phone: input.payee.phone } : { ...input.payee, name: known.name },
    }
  }

  // Chỉ khoản Khác được bỏ trống cơ sở (khoản chung); các loại khác vẫn gắn với một cơ sở.
  if (!input.facilityId && input.type !== 'manual_other') throw fail('Khoản nhập tay cần chọn cơ sở')
  if (!input.title) throw fail('Khoản nhập tay cần có nội dung')
  const inScope = input.facilityId ? ctx.isAdmin || ctx.facilityIds.has(input.facilityId) : seesAllFacilities(ctx)
  if (!inScope)
    throw new ForbiddenError(
      input.facilityId ? undefined : 'Khoản chung chỉ quản trị viên và người xem được tất cả toà lập được',
    )
  const refund = input.type === 'manual_refund'
  if (refund && !input.refundKind) throw fail('Chọn lý do hoàn tiền')
  if (refund && !input.note) throw fail(`${input.title}: nhập ghi chú cho khoản hoàn tiền`)
  return {
    ...base,
    facilityId: input.facilityId,
    title: refund ? refundTitle(input.refundKind!, input.title) : input.title,
    refundKind: refund ? input.refundKind : null,
    amount: amount(),
  }
}

/** Khoản tương ứng trong phiếu đang sửa: theo khoản gốc, khoản nhập tay theo vị trí form gửi lên. */
function previousOf(lines: RequestLine[], input: LineInput): RequestLine | null {
  if (input.sourceId) return lines.find((l) => l.type === input.type && l.sourceId === input.sourceId) ?? null
  const saved = input.savedIndex === undefined ? undefined : lines[input.savedIndex]
  return saved && !saved.sourceId && saved.type === input.type ? saved : null
}

/** Số tiền khác giá cũ thì phải có lý do; giữ nguyên số đã gửi thì giữ nguyên lần điều chỉnh trước. */
function adjustmentOf(
  ctx: AccessContext,
  line: Omit<Built, 'key'>,
  input: LineInput,
  previous: RequestLine | null,
): { adjustment: Adjustment | null; fresh: boolean } {
  const price = comparablePrice(input.type, line.purchaseKind, line.price)
  const from = input.type === 'advance' ? null : oldPriceOf(line.amount, price, previous)
  if (from === null) return { adjustment: null, fresh: false }
  const kept = previous?.amount === line.amount ? previous.adjustment : null
  if (kept && (!input.reason || input.reason === kept.reason)) return { adjustment: kept, fresh: false }
  if (!input.reason) throw fail(`${line.title}: nhập lý do điều chỉnh giá`)
  const adjustment = { from, reason: input.reason, byName: ctx.fullName, at: new Date().toISOString() }
  return { adjustment, fresh: true }
}

/** Kiểm từng khoản rồi gộp thành một đợt thanh toán. `before` là dữ liệu phiếu đang sửa. */
export async function buildDraft(
  db: DB,
  ctx: AccessContext,
  input: Parsed,
  before: RequestData | null = null,
): Promise<RequestDraft> {
  const lump = input.lumpSum !== undefined
  // Đặt hoặc bỏ dấu nội bộ cần quyền Tài chính nội bộ; không đổi thì ai sửa được phiếu cũng giữ nguyên.
  const internal = input.internal ?? before?.internal ?? false
  if (internal !== (before?.internal ?? false) && !canHandleInternal(ctx))
    throw new ForbiddenError('Bạn không có quyền đặt hoặc bỏ dấu phiếu nội bộ')
  if (lump) {
    for (const raw of input.lines) {
      if (!canBeLump(raw.type)) throw fail('Phiếu chỉ có tổng chỉ dùng cho khoản sửa chữa và khoản khác')
      if (raw.amount) throw fail('Phiếu chỉ có tổng thì không nhập số tiền từng khoản')
    }
  }
  const lines: RequestLine[] = []
  const adjusted: string[] = []
  const sourceKeys: string[] = []
  const lookups = lookupsFor(db, ctx)
  for (const [index, raw] of input.lines.entries()) {
    const { key, price, ...built } = await buildLine(db, ctx, raw, lookups, lump)
    if (!built.payee.name) throw fail(`Khoản ${index + 1} (${built.title}): nhập tên người nhận tiền`)
    if (raw.lineId && lines.some((l) => l.id === raw.lineId)) throw fail('Hai khoản trùng mã, hãy mở lại form')
    if (key) {
      if (sourceKeys.includes(key)) throw fail('Một khoản bị chọn hai lần')
      sourceKeys.push(key)
    }
    const { adjustment, fresh } = lump
      ? { adjustment: null, fresh: false }
      : adjustmentOf(ctx, { ...built, price }, raw, previousOf(before?.lines ?? [], raw))
    if (fresh) adjusted.push(adjustmentText(built.title, adjustment!.from, built.amount, adjustment!.reason))
    // Mã khoản để gắn ảnh và ghi chú riêng của từng khoản.
    const extra = { id: raw.lineId ?? crypto.randomUUID(), ...(raw.note ? { note: raw.note } : {}) }
    lines.push({ ...built, ...extra, type: raw.type, adjustment })
  }
  if (lines.some((l) => groupOf(l.type) !== groupOf(lines[0].type))) throw fail('Mỗi phiếu chỉ một loại khoản chi')
  const other = lines.find((l) => !samePayee(l.payee.name, lines[0].payee.name))
  if (other) throw fail(`Mỗi phiếu chỉ một người nhận, đang có ${lines[0].payee.name} và ${other.payee.name}`)
  // Khoản ứng lấy số tài khoản từ hồ sơ nhân viên nên cả phiếu dùng theo khoản đó.
  const { payee } = lines.find((l) => l.type === 'advance') ?? lines[0]
  // Giữ lần điều chỉnh tổng khi người sửa phiếu không đổi tổng.
  const lumpAdjustment = before && before.lumpSum === input.lumpSum ? (before.lumpAdjustment ?? null) : null
  const surcharge = input.surcharge ?? 0
  if (surcharge) {
    if (surcharge < 0 && !lines.every((l) => canReduceTotal(l.type)))
      throw fail('Phiếu mua hàng, hoàn ứng chỉ cộng thêm được; muốn giảm thì sửa số từng khoản')
    if (!input.surchargeNote) throw fail('Nhập nội dung của phần cộng, giảm tổng')
  }
  const data: RequestData = {
    lines: lines.map((l) => ({ ...l, payee })),
    ...(surcharge ? { surcharge, surchargeNote: input.surchargeNote } : {}),
    ...(lump ? { lumpSum: input.lumpSum, lumpAdjustment } : {}),
    ...(internal ? { internal: true } : {}),
  }
  if (surcharge && (requestTotal(data) <= 0 || (!lump && payableAmounts(data).some((amount) => amount <= 0))))
    throw fail('Số tiền giảm quá lớn so với các khoản')
  const facilityIds = facilityIdsOf(data)
  return {
    // Chỉ ghi cơ sở ở cấp phiếu khi cả đợt cùng một cơ sở.
    facilityId: facilityIds.length === 1 && lines.every((l) => l.facilityId) ? facilityIds[0] : null,
    title: lines.length === 1 ? lines[0].title : `Đợt ${lines.length} khoản: ${groupLabels(lines)}`,
    note: input.note,
    amount: requestTotal(data),
    payee: payee.name,
    data,
    // Sự cố chi được nhiều lần nên không giữ khoá.
    sourceKeys: sourceKeys.filter((key) => !key.startsWith(`${SOURCE_KEYS.incident}:`)),
    adjusted,
  }
}
