import { can, canView, seesAllFacilities, type AccessContext, type Permission } from '@/domain/access'
import { formatDateVN } from '@/domain/dates'
import { apportion, formatVND } from '@/domain/money'

export const LINE_GROUPS = ['repair', 'purchase', 'reimbursement', 'refund', 'other'] as const
export type LineGroup = (typeof LINE_GROUPS)[number]
export const LINE_GROUP_LABELS: Record<LineGroup, string> = {
  repair: 'Sửa chữa',
  purchase: 'Mua hàng',
  reimbursement: 'Hoàn ứng',
  refund: 'Hoàn tiền khách',
  other: 'Khác',
}

export const LINE_TYPES = [
  'incident',
  'maintenance',
  'manual_repair',
  'purchase',
  'advance',
  'manual_advance',
  'manual_refund',
  'manual_other',
] as const
export type LineType = (typeof LINE_TYPES)[number]

/** Lý do hoàn tiền cho khách. */
export const REFUND_KINDS = ['misdirected', 'overpaid', 'damage_deposit'] as const
export type RefundKind = (typeof REFUND_KINDS)[number]
export const REFUND_KIND_LABELS: Record<RefundKind, string> = {
  misdirected: 'Chuyển nhầm',
  overpaid: 'Chuyển dư',
  damage_deposit: 'Cọc đồ hư, sửa chữa',
}

/** Khoá trong `files.meta` gắn một ảnh với khoản của phiếu (server đọc bằng `meta->>'lineId'`). */
export const LINE_FILE_KEY = 'lineId'

const refundPrefix = (kind: RefundKind) => `Hoàn tiền khách (${REFUND_KIND_LABELS[kind]}): `
/** Nội dung ghi trên phiếu của khoản hoàn tiền khách: lý do đứng đầu để người duyệt thấy ngay. */
export const refundTitle = (kind: RefundKind, content: string) => `${refundPrefix(kind)}${content}`
/** Bỏ phần lý do đã ghép ở đầu, còn lại nội dung người lập nhập (dùng khi mở lại phiếu để sửa). */
export const refundContent = (kind: RefundKind, title: string) =>
  title.startsWith(refundPrefix(kind)) ? title.slice(refundPrefix(kind).length) : title

const GROUP_OF: Record<LineType, LineGroup> = {
  incident: 'repair',
  maintenance: 'repair',
  manual_repair: 'repair',
  purchase: 'purchase',
  advance: 'reimbursement',
  manual_advance: 'reimbursement',
  manual_refund: 'refund',
  manual_other: 'other',
}
export const groupOf = (type: LineType): LineGroup => GROUP_OF[type]

/** Đúng bản ghi gốc của khoản, để mở lại từ phiếu; khoản nhập tay không có. */
export function sourceHref(line: { type: LineType; sourceId: string | null }): string | null {
  if (!line.sourceId) return null
  if (line.type === 'incident') return `/incidents/${line.sourceId}`
  if (line.type === 'maintenance') return `/maintenance?log=${line.sourceId}`
  if (line.type === 'purchase') return `/purchasing?open=${line.sourceId}`
  return `/short-term-cash?month=all&focus=${line.sourceId}`
}

/** Nguồn của dòng: mở được, người xem không có quyền màn đó, hoặc bản ghi đã bị xoá. */
export type SourceState = 'ok' | 'no_access' | 'missing'
export const SOURCE_STATE_NOTES: Record<Exclude<SourceState, 'ok'>, string> = {
  no_access: 'Bạn không có quyền mở khoản gốc',
  missing: 'Khoản gốc đã bị xoá',
}

export type Payee = {
  name: string
  phone: string
  bankName: string
  bankAccount: string
  bankAccountName: string
}

/** Lần điều chỉnh giá gần nhất của một khoản. */
export type Adjustment = {
  /** Giá cũ, giữ nguyên qua các lần điều chỉnh sau. */
  from: number
  reason: string
  byName: string
  /** ISO. */
  at: string
}

export type RequestLine = {
  /** Mã riêng của khoản để gắn ảnh; phiếu lập trước đây không có. */
  id?: string
  type: LineType
  sourceId: string | null
  facilityId: string | null
  roomId: string | null
  title: string
  amount: number
  /** Chỉ dùng cho khoản mua hàng. */
  purchaseKind: 'deposit' | 'payment' | null
  /** Chỉ dùng cho khoản hoàn tiền khách; phiếu cũ không có. */
  refundKind?: RefundKind | null
  /** Ghi chú riêng của khoản; bắt buộc với khoản hoàn tiền khách. */
  note?: string
  /** Ngày của khoản gốc (yyyy-mm-dd): báo sự cố, làm bảo trì, ứng tiền, nhận hàng. Không có thì null; phiếu cũ chưa ghi. */
  date?: string | null
  payee: Payee
  /** Không có hoặc null: giá chưa điều chỉnh. */
  adjustment?: Adjustment | null
}

type PreviousPrice = Pick<RequestLine, 'amount' | 'adjustment'> | null

/** Khoản ứng lấy từ Quỹ tiền mặt được hoàn đúng số đã ứng nên không điều chỉnh. */
export const canAdjustAmount = (type: LineType) => type !== 'advance'

/** Giá của khoản gốc dùng để so; đặt cọc chỉ là một phần nên không so. */
export const comparablePrice = (type: LineType, purchaseKind: string | null, price: number | null | undefined) =>
  price && !(type === 'purchase' && purchaseKind === 'deposit') ? price : null

/**
 * Giá cũ cần hiện cạnh số tiền đang nhập; null là không phải điều chỉnh.
 * Giữ nguyên số của lần gửi trước thì không tính là điều chỉnh mới.
 */
export function oldPriceOf(amount: number, sourcePrice: number | null, previous: PreviousPrice): number | null {
  if (previous && amount === previous.amount) return previous.adjustment?.from ?? null
  const from = previous?.adjustment?.from ?? sourcePrice ?? previous?.amount ?? null
  return from === amount ? null : from
}

export const totalBeforeAdjustment = (lines: RequestLine[]) =>
  lines.reduce((sum, l) => sum + (l.adjustment?.from ?? l.amount), 0)

/** Chỉ sửa chữa và khác lập được bằng một tổng; mua hàng, hoàn ứng, hoàn tiền khách cần số từng khoản. */
export const canBeLump = (type: LineType) => groupOf(type) === 'repair' || groupOf(type) === 'other'

/** Phiếu chỉ có tổng: các khoản chỉ liệt kê (`amount` 0), số tiền nằm ở `lumpSum`. */
export const isLump = (data: RequestData): boolean => data.lumpSum !== undefined

/** Tổng của phiếu: số đã nhập (phiếu chỉ tổng) hoặc cộng các khoản, rồi cộng, giảm thêm nếu có. */
export const requestTotal = (data: RequestData): number =>
  (data.lumpSum ?? data.lines.reduce((sum, l) => sum + l.amount, 0)) + (data.surcharge ?? 0)

/** Tổng trước các lần điều chỉnh giá. */
export const requestTotalBeforeAdjustment = (data: RequestData): number =>
  (data.lumpSum !== undefined ? (data.lumpAdjustment?.from ?? data.lumpSum) : totalBeforeAdjustment(data.lines)) +
  (data.surcharge ?? 0)

/**
 * Giảm tổng chỉ làm được khi mọi khoản ghi thẳng vào Thu chi (sửa chữa, hoàn tiền khách, khác);
 * mua hàng và hoàn ứng trả đúng số của khoản gốc nên chỉ cộng thêm được.
 */
export const canReduceTotal = (type: LineType) => writesExpense(type)

/** Phần cộng, giảm chia vào từng khoản; không thì (mua hàng, hoàn ứng) ghi thành một dòng Thu chi riêng. */
export const splitsSurcharge = (data: RequestData): boolean =>
  data.lumpSum === undefined && data.lines.every((l) => writesExpense(l.type))

/** Số tiền thực chi của từng khoản. */
export const payableAmounts = (data: RequestData): number[] => {
  const amounts = data.lines.map((l) => l.amount)
  return splitsSurcharge(data) ? apportion(amounts, data.surcharge ?? 0) : amounts
}

/** Các dòng Thu chi phiếu đã ghi lúc chi, để hoàn tác đúng từng dòng. */
export function paidExpenseRows(data: RequestData): { facilityId: string | null; amount: number }[] {
  const lump = lumpExpenseOf(data)
  if (lump) return [lump]
  const amounts = payableAmounts(data)
  const rows = data.lines.flatMap((l, i) =>
    writesExpense(l.type) ? [{ facilityId: l.facilityId, amount: amounts[i]! }] : [],
  )
  if (data.surcharge && !splitsSurcharge(data))
    rows.push({ facilityId: lumpFacilityIdOf(data.lines), amount: data.surcharge })
  return rows
}

export const surchargeText = (surcharge: number, note = '') =>
  `${surcharge > 0 ? 'Cộng thêm' : 'Giảm'}: ${surcharge > 0 ? '+' : '−'}${formatVND(Math.abs(surcharge))} ₫${note ? ` (${note})` : ''}`

/** Dòng Thu chi duy nhất của phiếu chỉ có tổng đã chi; null khi phiếu nhập từng khoản. */
export function lumpExpenseOf(data: RequestData): { facilityId: string | null; amount: number } | null {
  return data.lumpSum === undefined
    ? null
    : { facilityId: lumpFacilityIdOf(data.lines), amount: data.lumpSum + (data.surcharge ?? 0) }
}

/** Cơ sở ghi dòng Thu chi của phiếu chỉ tổng: cơ sở chung của mọi khoản; không có hoặc khác nhau thì chung (null). */
export function lumpFacilityIdOf(lines: RequestLine[]): string | null {
  const first = lines[0]?.facilityId ?? null
  return first !== null && lines.every((l) => l.facilityId === first) ? first : null
}

/** Phòng ghi dòng Thu chi: chỉ khi mọi khoản cùng một phòng. */
export function lumpRoomIdOf(lines: RequestLine[]): string | null {
  const first = lines[0]?.roomId ?? null
  return first !== null && lines.every((l) => l.roomId === first) ? first : null
}

export const adjustmentText = (title: string, from: number, to: number, reason: string) =>
  `${title}: ${formatVND(from)} → ${formatVND(to)} ₫. Lý do: ${reason}`

/** Tiêu đề khoản gốc đã có sẵn ngày ở cuối, vd. "Bảo trì: Điều hoà (12/12/2026)". */
const TRAILING_DATE = / \(\d{2}\/\d{2}\/\d{4}\)$/

/**
 * Từng khoản của phiếu cho tin Telegram: nội dung, ngày, số tiền (kèm giá cũ nếu đã điều chỉnh).
 * Chỉ liệt kê `limit` khoản đầu; số tài khoản không bao giờ đưa vào đây.
 */
export function noticeLines(lines: RequestLine[], limit: number, lump = false): string {
  const shown = lines.slice(0, limit).flatMap((line, index) => {
    const title = line.date ? line.title.replace(TRAILING_DATE, '') : line.title
    const facts = [line.date ? `📅 ${formatDateVN(line.date)}` : '', lump ? '' : `💰 ${formatVND(line.amount)} ₫`]
    const rows = [`${index + 1}. ${title}`, facts.filter(Boolean).join(' · ')].filter(Boolean)
    if (line.adjustment) rows.push(`✏️ Giá cũ ${formatVND(line.adjustment.from)} ₫: ${line.adjustment.reason}`)
    return rows
  })
  if (lines.length > limit) shown.push(`… và ${lines.length - limit} khoản nữa`)
  return shown.join('\n')
}

export type RequestData = {
  lines: RequestLine[]
  /** Có giá trị là phiếu chỉ có tổng: khoản không mang tiền, `amount` của phiếu bằng số này. */
  lumpSum?: number
  /** Cộng thêm (dương) hoặc giảm (âm) trên tổng phiếu, kèm nội dung. */
  surcharge?: number
  surchargeNote?: string
  /** Lần điều chỉnh gần nhất của tổng (phiếu chỉ có tổng). */
  lumpAdjustment?: Adjustment | null
  /** Phiếu nội bộ (vd. chi lương, thanh toán bên ngoài): chỉ người lập, quản trị và người có quyền Tài chính nội bộ thấy, duyệt, chi. */
  internal?: boolean
}

export const facilityIdsOf = (data: RequestData) => [
  ...new Set(data.lines.map((l) => l.facilityId).filter((id): id is string => !!id)),
]

export const groupLabels = (lines: RequestLine[]) =>
  LINE_GROUPS.filter((g) => lines.some((l) => groupOf(l.type) === g))
    .map((g) => LINE_GROUP_LABELS[g])
    .join(', ')

const payeeKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi')

/** Một phiếu chỉ chi cho một người: so tên không kể hoa thường, khoảng trắng thừa. */
export const samePayee = (a: string, b: string) => payeeKey(a) === payeeKey(b)

export const bankText = (payee: Payee) =>
  [payee.bankName, payee.bankAccount, payee.bankAccountName].filter(Boolean).join(' · ')

export const REQUEST_STATUSES = ['pending', 'returned', 'approved', 'paid'] as const
export type RequestStatus = (typeof REQUEST_STATUSES)[number]
export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  pending: 'Chờ duyệt',
  returned: 'Từ chối',
  approved: 'Chờ chi',
  paid: 'Đã chi',
}

export const REQUEST_EVENT_LABELS: Record<string, string> = {
  created: 'Gửi duyệt',
  updated: 'Sửa và gửi lại',
  adjusted: 'Điều chỉnh giá',
  resent: 'Gửi duyệt lại',
  approved: 'Duyệt',
  returned: 'Từ chối, yêu cầu xem lại',
  paid: 'Đã chi',
  method_changed: 'Đổi phương thức chi',
  reopened: 'Mở lại để chi lại',
}

export type RequestRule = {
  status: RequestStatus
  createdBy: string
  data: RequestData
}

/** Khoản ghi vào Thu chi chọn chuyển khoản/tiền mặt; mua hàng và khoản đã ứng chọn nguồn tiền. */
export const writesExpense = (type: LineType) => type !== 'purchase' && type !== 'advance'
/** Nhóm của khoản chi ghi vào Thu chi: chỉ khoản sửa chữa tính là sửa chữa. */
export const expenseCategoryOf = (type: LineType) =>
  groupOf(type) === 'repair' ? ('repair' as const) : ('other' as const)
/** Hình thức thực chi; tiền mặt ở phiếu luôn lấy từ Quỹ kế toán. */
export const PAY_METHODS = [
  { value: 'transfer', label: 'Chuyển khoản' },
  { value: 'cash', label: 'Tiền mặt — trừ Quỹ kế toán' },
]

/** Phải có quyền ở mọi cơ sở có trong đợt. */
const inFacility = (ctx: AccessContext, r: RequestRule) => {
  if (ctx.isAdmin) return true
  const ids = facilityIdsOf(r.data)
  // Phiếu chỉ tổng không khoản nào có cơ sở là phiếu chung; phiếu cũ không đổi.
  if (ids.length === 0) return !isLump(r.data) || seesAllFacilities(ctx)
  return ids.every((id) => ctx.facilityIds.has(id))
}
/** Thẻ gắn cạnh mã phiếu nội bộ ở danh sách, trang phiếu và trang Duyệt. */
export const INTERNAL_TAG = 'Nội bộ'

/**
 * Phiếu nội bộ chỉ quản trị viên, người có quyền Tài chính nội bộ, Duyệt chi hoặc Chi tiền (hai quyền sau mặc định
 * kèm Tài chính nội bộ) xem được, kể cả người lập đã bị thu quyền.
 */
export const canHandleInternal = (ctx: AccessContext) =>
  ctx.isAdmin || can(ctx, 'finance_internal') || can(ctx, 'payments_approve') || can(ctx, 'payments_pay')
const internalOk = (ctx: AccessContext, r: RequestRule) => !r.data.internal || canHandleInternal(ctx)

/** Kiểm phạm vi phiếu trước quyền; ngoài phạm vi thì ghi cho Soi quyền vì `can()` không được gọi tới. */
function reaches(ctx: AccessContext, r: RequestRule, permission: Permission, kind: 'view' | 'do'): boolean {
  if (!inFacility(ctx, r)) {
    const facilityId = facilityIdsOf(r.data).find((id) => !ctx.facilityIds.has(id)) ?? null
    ctx.trace?.({ permission, kind, facilityId, allowed: false, reason: 'out_of_scope', sources: [] })
    return false
  }
  return internalOk(ctx, r)
}

/** Chỉ người duyệt chỉnh giá, lúc phiếu còn chờ duyệt; duyệt xong thì muốn đổi phải làm lại từ đầu. */
export const canAdjustPrice = (ctx: AccessContext, r: RequestRule) => canApprove(ctx, r)
const isOpenForEdit = (r: RequestRule) => r.status === 'pending' || r.status === 'returned'

export function canSeeRequest(ctx: AccessContext, r: RequestRule): boolean {
  if (ctx.isAdmin) return true
  const mine = r.createdBy === ctx.userId
  if (r.data.internal) return canHandleInternal(ctx) && (mine || reaches(ctx, r, 'finance_internal', 'view'))
  if (mine) return true
  if (!reaches(ctx, r, 'payments', 'view')) return false
  return canView(ctx, 'payments') || can(ctx, 'payments_approve') || can(ctx, 'payments_pay')
}

/**
 * Phiếu chờ duyệt được vào thẳng Chờ chi, không qua bước duyệt: quản trị viên với mọi phiếu,
 * người có quyền Lập phiếu không cần duyệt với phiếu mình lập.
 */
export function canSkipApproval(ctx: AccessContext, r: RequestRule): boolean {
  if (r.status !== 'pending') return false
  if (ctx.isAdmin) return true
  return r.createdBy === ctx.userId && canSeeRequest(ctx, r) && can(ctx, 'payments_direct')
}

/** Không ai tự duyệt phiếu mình lập, trừ quản trị viên. */
export function canApprove(ctx: AccessContext, r: RequestRule): boolean {
  return (
    r.status === 'pending' &&
    reaches(ctx, r, 'payments_approve', 'do') &&
    can(ctx, 'payments_approve') &&
    (ctx.isAdmin || r.createdBy !== ctx.userId)
  )
}

export function canPay(ctx: AccessContext, r: RequestRule): boolean {
  return r.status === 'approved' && reaches(ctx, r, 'payments_pay', 'do') && can(ctx, 'payments_pay')
}

/** Người có quyền Chi tiền (ở cơ sở của phiếu) được sửa phương thức/chứng từ hoặc hoàn phiếu đã chi ở Quỹ kế toán. */
export function canManagePaidPayout(ctx: AccessContext, r: RequestRule): boolean {
  return r.status === 'paid' && inFacility(ctx, r) && internalOk(ctx, r) && can(ctx, 'payments_pay')
}

/**
 * Người duyệt từ chối khi chờ duyệt. Đã duyệt thì người chi chỉ còn chi tiền;
 * riêng quản trị viên vẫn từ chối được.
 */
export const canReturn = (ctx: AccessContext, r: RequestRule) =>
  canApprove(ctx, r) || (ctx.isAdmin && r.status === 'approved')

/**
 * Chờ duyệt hoặc bị từ chối: người lập sửa. Đã duyệt: chỉ người lập có quyền Lập phiếu không cần duyệt sửa được,
 * người khác xoá rồi lập lại. Quản trị viên sửa được mọi phiếu chưa chi.
 */
export function canEditRequest(ctx: AccessContext, r: RequestRule): boolean {
  if (r.status === 'paid') return false
  if (ctx.isAdmin) return true
  if (r.createdBy !== ctx.userId || !canSeeRequest(ctx, r)) return false
  return isOpenForEdit(r) || can(ctx, 'payments_direct')
}

/**
 * Chưa chi: người lập xoá phiếu mình gửi, ở trạng thái nào cũng được. Đã chi: chỉ quản trị viên và người có quyền
 * Tài chính nội bộ (xoá thì hoàn tác được các khoản đã ghi). Xoá là mất cả ở trang Duyệt lẫn Đề nghị chi.
 */
export function canDeleteRequest(ctx: AccessContext, r: RequestRule): boolean {
  if (ctx.isAdmin) return true
  if (!canSeeRequest(ctx, r)) return false
  return r.status === 'paid' ? canHandleInternal(ctx) : r.createdBy === ctx.userId
}

/** Người sửa được phiếu thì nhắc duyệt được. */
export const canResendRequest = (ctx: AccessContext, r: RequestRule) => r.status === 'pending' && canEditRequest(ctx, r)

/**
 * Lúc sớm nhất được gửi duyệt lại, null là gửi được ngay.
 * `delivered`: tin của lần gửi đầu hoặc lần sửa đã tới Telegram; chưa tới đâu thì không bắt chờ.
 */
export function resendAvailableAt(
  events: { action: string; createdAt: Date }[],
  delivered: boolean,
  /** Mỗi lần gửi tin duyệt phải cách lần trước chừng này giờ. */
  hours: number,
  now = new Date(),
): Date | null {
  // Bị từ chối hoặc vừa sửa thì tính lại từ đầu: sửa xong được gửi duyệt lại ngay.
  const ordered = [...events].sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime())
  const restart = ordered.map((e) => e.action).findLastIndex((a) => a === 'returned' || a === 'updated')
  const sends = ordered
    .slice(restart + 1)
    .filter((e) => e.action === 'resent' || (delivered && ['created', 'adjusted'].includes(e.action)))
  if (!sends.length) return null
  const at = new Date(Math.max(...sends.map((e) => e.createdAt.getTime())) + hours * 3_600_000)
  return at > now ? at : null
}

/** Chứng từ: người lập, sửa đính kèm trước khi duyệt; người chi đính kèm từ lúc chờ chi. */
export function canAttach(ctx: AccessContext, r: RequestRule): boolean {
  if (canEditRequest(ctx, r)) return true
  return (
    (r.status === 'approved' || r.status === 'paid') &&
    inFacility(ctx, r) &&
    internalOk(ctx, r) &&
    can(ctx, 'payments_pay')
  )
}

/** Số tài khoản đầy đủ chỉ cho người lập, người sửa, người duyệt và người chi. */
export function canSeeBank(ctx: AccessContext, r: RequestRule): boolean {
  if (ctx.isAdmin || r.createdBy === ctx.userId || canEditRequest(ctx, r)) return true
  return inFacility(ctx, r) && internalOk(ctx, r) && (can(ctx, 'payments_approve') || can(ctx, 'payments_pay'))
}

/** Che số tài khoản, chừa 4 số cuối. */
export function maskBank(data: RequestData): RequestData {
  return {
    ...data,
    lines: data.lines.map((l) => ({
      ...l,
      payee: { ...l.payee, bankAccount: l.payee.bankAccount && `••••${l.payee.bankAccount.slice(-4)}` },
    })),
  }
}

/** Ảnh biên nhận người chi đính vào phiếu lúc bấm Đã chi (khác chứng từ lúc lập phiếu); đi kèm tin Telegram "Đã chi". */
export const PAID_RECEIPT_KIND = 'receipt'
