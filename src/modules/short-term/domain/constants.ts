export const HOUSEKEEPING_INTERVAL_DAYS = 4

export const STAY_STATUSES = ['checked_in', 'checked_out', 'cancelled'] as const
export type StayStatus = (typeof STAY_STATUSES)[number]

export const STAY_STATUS_LABELS: Record<StayStatus, string> = {
  checked_in: 'Đang ở',
  checked_out: 'Đã trả phòng',
  cancelled: 'Đã huỷ',
}

export const CONTACT_CHANNELS = [
  'zalo',
  'whatsapp',
  'kakaotalk',
  'line',
  'telegram',
  'messenger',
  'ota',
  'other',
] as const
export type ContactChannel = (typeof CONTACT_CHANNELS)[number]

export const CONTACT_CHANNEL_LABELS: Record<ContactChannel, string> = {
  zalo: 'Zalo',
  whatsapp: 'WhatsApp',
  kakaotalk: 'KakaoTalk',
  line: 'Line',
  telegram: 'Telegram',
  messenger: 'Messenger',
  ota: 'Kênh OTA',
  other: 'Khác',
}

export const GUEST_ID_TYPES = ['passport', 'cccd'] as const
export type GuestIdType = (typeof GUEST_ID_TYPES)[number]

export const GUEST_ID_TYPE_LABELS: Record<GuestIdType, string> = {
  passport: 'Passport',
  cccd: 'CCCD',
}

export const HOUSEKEEPING_STATUSES = ['pending', 'done', 'declined'] as const
export type HousekeepingStatus = (typeof HOUSEKEEPING_STATUSES)[number]

export const HOUSEKEEPING_STATUS_LABELS: Record<HousekeepingStatus, string> = {
  pending: 'Cần dọn',
  done: 'Đã dọn',
  declined: 'Không dọn',
}

export const CASH_CATEGORY_DIRECTIONS = ['in', 'out'] as const
export type CashCategoryDirection = (typeof CASH_CATEGORY_DIRECTIONS)[number]

export const CASH_CATEGORY_DIRECTION_LABELS: Record<CashCategoryDirection, string> = {
  in: 'Thu tiền mặt',
  out: 'Chi tiền mặt',
}

export const CASH_TRANSACTION_KINDS = ['cash_in', 'cash_out', 'staff_advance', 'fund_topup', 'fund_withdraw'] as const
export type CashTransactionKind = (typeof CASH_TRANSACTION_KINDS)[number]

export const CASH_TRANSACTION_KIND_LABELS: Record<CashTransactionKind, string> = {
  cash_in: 'Thu tiền mặt',
  cash_out: 'Chi từ quỹ',
  staff_advance: 'NV ứng tiền',
  fund_topup: 'Nạp quỹ',
  fund_withdraw: 'Rút / nộp quỹ',
}

export const REIMBURSEMENT_METHODS = ['external', 'cash_fund'] as const
export type ReimbursementMethod = (typeof REIMBURSEMENT_METHODS)[number]

export const REIMBURSEMENT_METHOD_LABELS: Record<ReimbursementMethod, string> = {
  external: 'Hoàn ngoài quỹ / chuyển khoản',
  cash_fund: 'Hoàn từ quỹ tiền mặt',
}

export const CASH_FUND_STATUSES = ['in_fund', 'in_box'] as const
export type CashFundStatus = (typeof CASH_FUND_STATUSES)[number]

export const CASH_FUND_STATUS_LABELS: Record<CashFundStatus, string> = {
  in_fund: 'Đã vào quỹ',
  in_box: 'Đang trong hộp',
}

export const CHANGE_RETURN_METHODS = ['cash_fund', 'staff_advance', 'from_box', 'guest_credit'] as const
export type ChangeReturnMethod = (typeof CHANGE_RETURN_METHODS)[number]

export const CHANGE_RETURN_METHOD_LABELS: Record<ChangeReturnMethod, string> = {
  cash_fund: 'Lấy từ quỹ tiền mặt',
  staff_advance: 'Nhân viên ứng tiền túi',
  from_box: 'Trừ trực tiếp từ tiền trong hộp',
  guest_credit: 'Giữ lại cho khách dùng lần sau',
}

export const GUEST_CREDIT_SOURCES = ['bank_transfer', 'cash_change'] as const
export type GuestCreditSource = (typeof GUEST_CREDIT_SOURCES)[number]

export const GUEST_CREDIT_SOURCE_LABELS: Record<GuestCreditSource, string> = {
  bank_transfer: 'Chuyển khoản dư',
  cash_change: 'Tiền mặt giữ lại',
}

export const GUEST_CREDIT_USAGE_KINDS = ['apply', 'refund_transfer', 'refund_cash'] as const
export type GuestCreditUsageKind = (typeof GUEST_CREDIT_USAGE_KINDS)[number]

export const GUEST_CREDIT_USAGE_KIND_LABELS: Record<GuestCreditUsageKind, string> = {
  apply: 'Khách dùng lần sau',
  refund_transfer: 'Hoàn chuyển khoản',
  refund_cash: 'Hoàn tiền mặt từ quỹ',
}
