import { can, canView, type AccessContext } from '@/domain/access'
import { formatVND } from '@/domain/money'

export const LINE_GROUPS = ['repair', 'purchase', 'reimbursement'] as const
export type LineGroup = (typeof LINE_GROUPS)[number]
export const LINE_GROUP_LABELS: Record<LineGroup, string> = {
  repair: 'Sửa chữa',
  purchase: 'Mua hàng',
  reimbursement: 'Hoàn ứng',
}

export const LINE_TYPES = ['incident', 'maintenance', 'manual_repair', 'purchase', 'advance', 'manual_advance'] as const
export type LineType = (typeof LINE_TYPES)[number]

const GROUP_OF: Record<LineType, LineGroup> = {
  incident: 'repair',
  maintenance: 'repair',
  manual_repair: 'repair',
  purchase: 'purchase',
  advance: 'reimbursement',
  manual_advance: 'reimbursement',
}
export const groupOf = (type: LineType): LineGroup => GROUP_OF[type]

/** Màn gốc của khoản, để mở lại từ phiếu; khoản nhập tay không có. */
export function sourceHref(line: { type: LineType; sourceId: string | null }): string | null {
  if (!line.sourceId) return null
  if (line.type === 'incident') return `/incidents/${line.sourceId}`
  if (line.type === 'maintenance') return '/maintenance'
  if (line.type === 'purchase') return '/purchasing'
  return '/short-term-cash'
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
  type: LineType
  sourceId: string | null
  facilityId: string | null
  roomId: string | null
  title: string
  amount: number
  /** Chỉ dùng cho khoản mua hàng. */
  purchaseKind: 'deposit' | 'payment' | null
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

export const adjustmentText = (title: string, from: number, to: number, reason: string) =>
  `${title}: ${formatVND(from)} → ${formatVND(to)} ₫. Lý do: ${reason}`

export type RequestData = { lines: RequestLine[] }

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
  returned: 'Cần xem lại',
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
}

export type RequestRule = {
  status: RequestStatus
  createdBy: string
  data: RequestData
}

/** Khoản ghi vào Thu chi chọn chuyển khoản/tiền mặt; mua hàng và khoản đã ứng chọn nguồn tiền. */
export const writesExpense = (type: LineType) => type !== 'purchase' && type !== 'advance'
export const EXPENSE_METHODS = [
  { value: 'transfer', label: 'Chuyển khoản' },
  { value: 'cash', label: 'Tiền mặt' },
]
export const SOURCE_METHODS = [
  { value: 'external', label: 'Chuyển khoản / ngoài quỹ' },
  { value: 'cash_fund', label: 'Từ quỹ tiền mặt' },
]

/** Phải có quyền ở mọi cơ sở có trong đợt. */
const inFacility = (ctx: AccessContext, r: RequestRule) =>
  ctx.isAdmin || facilityIdsOf(r.data).every((id) => ctx.facilityIds.has(id))
/** Người duyệt chỉnh giá khi chờ duyệt; người chi chỉnh khi chờ chi. */
export const canAdjustPrice = (ctx: AccessContext, r: RequestRule) => canApprove(ctx, r) || canPay(ctx, r)
const isOpenForEdit = (r: RequestRule) => r.status === 'pending' || r.status === 'returned'

export function canSeeRequest(ctx: AccessContext, r: RequestRule): boolean {
  if (ctx.isAdmin || r.createdBy === ctx.userId) return true
  if (!inFacility(ctx, r)) return false
  return canView(ctx, 'payments') || can(ctx, 'payments_approve') || can(ctx, 'payments_pay')
}

/** Không ai tự duyệt phiếu mình lập, trừ quản trị viên. */
export function canApprove(ctx: AccessContext, r: RequestRule): boolean {
  return (
    r.status === 'pending' &&
    inFacility(ctx, r) &&
    can(ctx, 'payments_approve') &&
    (ctx.isAdmin || r.createdBy !== ctx.userId)
  )
}

export function canPay(ctx: AccessContext, r: RequestRule): boolean {
  return r.status === 'approved' && inFacility(ctx, r) && can(ctx, 'payments_pay')
}

/** Người duyệt từ chối khi chờ duyệt; người chi từ chối khi chờ chi. */
export const canReturn = (ctx: AccessContext, r: RequestRule) => canApprove(ctx, r) || canPay(ctx, r)

export function canEditRequest(ctx: AccessContext, r: RequestRule): boolean {
  if (!isOpenForEdit(r)) return false
  if (ctx.isAdmin || r.createdBy === ctx.userId) return true
  return inFacility(ctx, r) && can(ctx, 'payments')
}

export function canDeleteRequest(ctx: AccessContext, r: RequestRule): boolean {
  return r.status !== 'paid' && (ctx.isAdmin || r.createdBy === ctx.userId)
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
  // Bị từ chối thì tính lại từ đầu, và lần sửa để gửi lại không bắt chờ.
  const ordered = [...events].sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime())
  const returned = ordered.map((e) => e.action).lastIndexOf('returned')
  const since = ordered.slice(returned + 1)
  const resubmit = returned < 0 ? -1 : since.findIndex((e) => e.action === 'updated')
  const sends = since.filter(
    (e, i) =>
      i !== resubmit && (e.action === 'resent' || (delivered && ['created', 'updated', 'adjusted'].includes(e.action))),
  )
  if (!sends.length) return null
  const at = new Date(Math.max(...sends.map((e) => e.createdAt.getTime())) + hours * 3_600_000)
  return at > now ? at : null
}

/** Chứng từ: người lập, sửa đính kèm trước khi duyệt; người chi đính kèm từ lúc chờ chi. */
export function canAttach(ctx: AccessContext, r: RequestRule): boolean {
  if (canEditRequest(ctx, r)) return true
  return (r.status === 'approved' || r.status === 'paid') && inFacility(ctx, r) && can(ctx, 'payments_pay')
}

/** Số tài khoản đầy đủ chỉ cho người lập, người sửa, người duyệt và người chi. */
export function canSeeBank(ctx: AccessContext, r: RequestRule): boolean {
  if (ctx.isAdmin || r.createdBy === ctx.userId || canEditRequest(ctx, r)) return true
  return inFacility(ctx, r) && (can(ctx, 'payments_approve') || can(ctx, 'payments_pay'))
}

/** Che số tài khoản, chừa 4 số cuối. */
export function maskBank(data: RequestData): RequestData {
  return {
    lines: data.lines.map((l) => ({
      ...l,
      payee: { ...l.payee, bankAccount: l.payee.bankAccount && `••••${l.payee.bankAccount.slice(-4)}` },
    })),
  }
}
