/** Kênh liên hệ ngoài số điện thoại của khách (Zalo, OTA...). Dùng chung cho hồ sơ khách và dọn phòng. */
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

/** "Zalo: @khachA"; không có kênh lẫn nick thì trả chuỗi rỗng. */
export function formatContact(channel: string | null | undefined, handle: string | null | undefined): string {
  const label = channel ? (CONTACT_CHANNEL_LABELS[channel as ContactChannel] ?? channel) : ''
  return [label, handle?.trim()].filter(Boolean).join(': ')
}
