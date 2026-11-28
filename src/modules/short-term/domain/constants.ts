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
