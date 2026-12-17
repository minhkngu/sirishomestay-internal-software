import { eq } from 'drizzle-orm'
import { hrAttendanceRequests, hrEmployees } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { renderTelegramTemplate, TELEGRAM_EVENT_META } from '@/lib/telegram/notifications'
import {
  dispatchTelegramEvent,
  editTelegramMessage,
  getStorage,
  getUserTelegramId,
  listFiles,
  loadAccessContext,
  sendTelegramGroupMessage,
  sendTelegramPhotos,
  type TelegramPhoto,
} from '@/modules/platform'
import { canDecideCorrection, CORRECTION_KIND_LABELS, CORRECTION_OWNER, dayTimesText } from '../../domain/correction'
import { listCorrectionApprovers, type CorrectionRow } from './service'

const EVENT = 'attendance_request'

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

async function variablesOf(db: DB, row: CorrectionRow) {
  const [employee] = await db
    .select({ name: hrEmployees.fullName })
    .from(hrEmployees)
    .where(eq(hrEmployees.id, row.employeeId))
  return {
    nhan_vien: employee?.name ?? '',
    loai: CORRECTION_KIND_LABELS[row.kind],
    ngay_gio_sai: dayTimesText(row.wrongDay, row.oldStart, row.oldEnd),
    ngay_gio_dung: dayTimesText(row.day, row.actualStart, row.actualEnd),
    ca: row.shiftLabel,
    ly_do: row.reason,
  }
}

async function photosOf(db: DB, ctx: AccessContext, id: string): Promise<TelegramPhoto[]> {
  const storage = getStorage()
  const photos: TelegramPhoto[] = []
  for (const file of await listFiles(db, ctx, CORRECTION_OWNER, id)) {
    try {
      photos.push({
        data: await storage.read(file.storageKey),
        contentType: file.contentType,
        name: file.name || 'anh.jpg',
      })
    } catch (error) {
      console.error('Không đọc được ảnh yêu cầu chấm công:', error)
    }
  }
  return photos
}

/** Tin chờ duyệt: nhóm đã chọn trong Cài đặt và riêng từng người duyệt đã liên kết Telegram. */
export async function notifyCorrectionSent(db: DB, row: CorrectionRow, actor: AccessContext): Promise<void> {
  const variables = await variablesOf(db, row)
  const text = renderTelegramTemplate(TELEGRAM_EVENT_META[EVENT].defaultTemplate, variables)
  const photos = await photosOf(db, actor, row.id)
  const photoCaption = `Ảnh kèm yêu cầu sửa chấm công của ${variables.nhan_vien}`
  const replyMarkup = {
    inline_keyboard: [
      [
        { text: '✅ Duyệt', callback_data: `ac:a:${row.id}` },
        { text: '❌ Từ chối', callback_data: `ac:r:${row.id}` },
      ],
    ],
  }
  const group = await dispatchTelegramEvent(db, {
    eventType: EVENT,
    text,
    variables,
    replyMarkup,
    photos,
    photoCaption,
  })
  const messages = [...group.messages]
  for (const approver of await listCorrectionApprovers(db)) {
    if (!approver.telegramId) continue
    const ctx = await loadAccessContext(db, approver.id)
    if (!ctx || !canDecideCorrection(ctx, row)) continue
    if (photos.length) await sendTelegramPhotos(approver.telegramId, photos, { caption: photoCaption })
    const sent = await sendTelegramGroupMessage(db, approver.telegramId, text, { replyMarkup, protectContent: true })
    if (sent.ok && sent.messageId) messages.push({ chatId: sent.chatId, messageId: sent.messageId })
  }
  await db.update(hrAttendanceRequests).set({ telegramMessages: messages }).where(eq(hrAttendanceRequests.id, row.id))
}

/** Sửa các tin chờ duyệt thành kết quả (bỏ nút). */
async function closeMessages(row: CorrectionRow, summary: string) {
  for (const message of row.telegramMessages) await editTelegramMessage(message.chatId, message.messageId, summary)
}

/** Đã duyệt hoặc từ chối: đóng tin cũ và báo cho người gửi. */
export async function notifyCorrectionDecided(db: DB, row: CorrectionRow, actor: AccessContext): Promise<void> {
  const v = await variablesOf(db, row)
  const result =
    row.status === 'approved'
      ? `✅ ${escape(actor.fullName)} đã duyệt, bảng chấm công đã cập nhật`
      : `❌ ${escape(actor.fullName)} từ chối: ${escape(row.rejectReason)}`
  const summary = `🕒 <b>Sửa chấm công · ${escape(v.nhan_vien)}</b>\n${escape(v.ngay_gio_dung)}\n${result}`
  await closeMessages(row, summary)
  const telegramId = await getUserTelegramId(db, row.createdBy)
  if (telegramId) await sendTelegramGroupMessage(db, telegramId, summary, { protectContent: true })
}

export async function notifyCorrectionCancelled(row: CorrectionRow): Promise<void> {
  await closeMessages(row, '🗑 Yêu cầu sửa chấm công này đã được rút.')
}
