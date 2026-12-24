import { and, eq, isNotNull } from 'drizzle-orm'
import { hrEmployees, hrSalaryAdvances, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { can, type AccessContext } from '@/domain/access'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { PAYMENT_METHOD_DISPLAY_LABELS } from '@/domain/payment-labels'
import { buildTelegramDeepLink } from '@/lib/telegram/inline'
import { renderTelegramTemplate, TELEGRAM_EVENT_META } from '@/lib/telegram/notifications'
import {
  dispatchTelegramEvent,
  editTelegramMessage,
  getTelegramBotUsername,
  getUserTelegramId,
  loadAccessContext,
  sendTelegramGroupMessage,
} from '@/modules/platform'
import { ADVANCE_CALLBACK_PREFIX, canDecideAdvance, receivesAdvanceNotice } from '../../domain/advance-approvers'
import { listAdvanceApprovers, loadAdvanceApproverIds, type AdvanceRow } from './requests'

const EVENT = 'salary_advance_request'

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

async function variablesOf(db: DB, row: AdvanceRow) {
  const [employee] = await db
    .select({ name: hrEmployees.fullName })
    .from(hrEmployees)
    .where(eq(hrEmployees.id, row.employeeId))
  return {
    nhan_vien: employee?.name ?? '',
    so_tien: formatVND(Number(row.amount)),
    hinh_thuc: row.status === 'pending' ? 'Chọn khi chi' : (PAYMENT_METHOD_DISPLAY_LABELS[row.method] ?? row.method),
    ngay_can: formatDateVN(row.paidOn),
    ly_do: row.reason,
  }
}

/** Tin chờ duyệt: theo quy tắc nhóm ở Cài đặt và riêng từng người duyệt đã liên kết Telegram, kèm nút Duyệt, Từ chối. */
export async function notifyAdvanceRequested(db: DB, row: AdvanceRow): Promise<void> {
  const variables = await variablesOf(db, row)
  const text = renderTelegramTemplate(TELEGRAM_EVENT_META[EVENT].defaultTemplate, variables)
  const openUrl = buildTelegramDeepLink(getTelegramBotUsername(), `ad_${row.id}`)
  const replyMarkup = {
    inline_keyboard: [
      [
        { text: '✅ Duyệt', callback_data: `${ADVANCE_CALLBACK_PREFIX}a:${row.id}` },
        { text: '❌ Từ chối', callback_data: `${ADVANCE_CALLBACK_PREFIX}r:${row.id}` },
      ],
      ...(openUrl ? [[{ text: 'Mở yêu cầu', url: openUrl }]] : []),
    ],
  }
  const group = await dispatchTelegramEvent(db, { eventType: EVENT, text, variables, replyMarkup })
  const messages = [...group.messages]
  const approverIds = await loadAdvanceApproverIds(db)
  for (const approver of await listAdvanceApprovers(db)) {
    if (!approver.telegramId) continue
    const ctx = await loadAccessContext(db, approver.id)
    if (!ctx || !canDecideAdvance(ctx, row) || !receivesAdvanceNotice(approver.id, approverIds)) continue
    const sent = await sendTelegramGroupMessage(db, approver.telegramId, text, { replyMarkup, protectContent: true })
    if (sent.ok && sent.messageId) messages.push({ chatId: sent.chatId, messageId: sent.messageId })
  }
  await db.update(hrSalaryAdvances).set({ telegramMessages: messages }).where(eq(hrSalaryAdvances.id, row.id))
}

/** Sửa các tin chờ duyệt thành kết quả (bỏ nút). */
async function closeMessages(row: AdvanceRow, summary: string) {
  for (const message of row.telegramMessages) await editTelegramMessage(message.chatId, message.messageId, summary)
}

/** Đã duyệt hoặc từ chối: đóng tin cũ và báo cho nhân viên. */
export async function notifyAdvanceDecided(db: DB, row: AdvanceRow, actor: AccessContext): Promise<void> {
  const v = await variablesOf(db, row)
  const result =
    row.status === 'rejected'
      ? `❌ ${escape(actor.fullName)} từ chối: ${escape(row.rejectReason)}`
      : `✅ ${escape(actor.fullName)} đã duyệt, chờ nhân sự chi`
  const summary = `💸 <b>Ứng lương · ${escape(v.nhan_vien)}</b>\n${escape(v.so_tien)} · ${escape(v.hinh_thuc)}\n${result}`
  await closeMessages(row, summary)
  const telegramId = await getUserTelegramId(db, row.createdBy)
  if (telegramId) await sendTelegramGroupMessage(db, telegramId, summary, { protectContent: true })
}

export async function notifyAdvanceCancelled(row: AdvanceRow): Promise<void> {
  await closeMessages(row, '🗑 Yêu cầu ứng lương này đã được rút.')
}

/** Khoản ứng lập từ Đề nghị chi: báo nhóm và người chi để chi ngay, không qua bước duyệt. */
export async function notifyAdvanceToPay(db: DB, row: AdvanceRow): Promise<void> {
  const v = await variablesOf(db, row)
  const text = [
    `💸 <b>CẦN CHI ỨNG LƯƠNG · ${escape(v.nhan_vien)}</b>`,
    `💰 ${escape(v.so_tien)} ₫ · 📅 ${escape(v.ngay_can)}`,
    row.reason ? `📝 ${escape(row.reason)}` : '',
  ]
    .filter(Boolean)
    .join('\n')
  await dispatchTelegramEvent(db, { eventType: EVENT, text, variables: v })
  const linked = await db
    .select({ userId: userProfiles.id, telegramId: userProfiles.telegramUserId })
    .from(userProfiles)
    .where(and(eq(userProfiles.isActive, true), isNotNull(userProfiles.telegramUserId)))
  for (const { userId, telegramId } of linked) {
    if (userId === row.createdBy || !telegramId) continue
    const ctx = await loadAccessContext(db, userId)
    if (ctx && can(ctx, 'payments_pay')) await sendTelegramGroupMessage(db, telegramId, text, { protectContent: true })
  }
}
