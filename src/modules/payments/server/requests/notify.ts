import { and, eq, inArray, isNotNull } from 'drizzle-orm'
import { facilities, paymentRequests, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { formatVND } from '@/domain/money'
import { buildTelegramDeepLink } from '@/lib/telegram/inline'
import { renderTelegramTemplate, TELEGRAM_EVENT_META } from '@/lib/telegram/notifications'
import {
  dispatchTelegramEvent,
  editTelegramMessage,
  findTelegramGroup,
  getTelegramBotUsername,
  getUserTelegramId,
  loadAccessContext,
  readTelegramPhotos,
  sendTelegramGroupMessage,
  sendTelegramPhotos,
  telegramPhotoCaption,
} from '@/modules/platform'
import { NOTICE_HEADINGS, type NoticeEvent } from '../../domain/approval-settings'
import {
  canApprove,
  canPay,
  canSeeRequest,
  facilityIdsOf,
  groupLabels,
  isLump,
  noticeLines,
  PAID_RECEIPT_KIND,
  surchargeText,
} from '../../domain/payment-request'
import { getApprovalSettings } from '../settings/service'
import type { PaymentRequestRow } from './service'

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const EVENT = 'payment_request'
/** Tin chỉ liệt kê chừng này khoản; còn lại xem trong phiếu. Không bao giờ gửi số tài khoản. */
const LISTED = 10

const openButton = (id: string) => {
  const url = buildTelegramDeepLink(getTelegramBotUsername(), `pay_${id}`)
  return url ? [{ text: 'Mở phiếu', url }] : []
}

const markup = (rows: Record<string, string>[][]) => ({ inline_keyboard: rows.filter((r) => r.length) })

/** Sửa các tin đã gửi trước đó thành một dòng kết quả, bỏ nút. */
async function closeMessages(row: PaymentRequestRow, text: string) {
  const summary = `${escape(row.code)} · <b>${escape(row.title)}</b> · ${formatVND(row.amount)} ₫\n${text}`
  for (const message of row.telegramMessages) await editTelegramMessage(message.chatId, message.messageId, summary)
}

async function variablesOf(db: DB, row: PaymentRequestRow, heading: string) {
  const ids = facilityIdsOf(row.data)
  const places = ids.length
    ? await db.select({ name: facilities.name }).from(facilities).where(inArray(facilities.id, ids))
    : []
  const [creator] = await db
    .select({ name: userProfiles.fullName })
    .from(userProfiles)
    .where(eq(userProfiles.id, row.createdBy))
  return {
    tieu_de_tin: heading,
    ma: row.code,
    noi_dung: row.title,
    loai: groupLabels(row.data.lines),
    co_so: places.map((p) => p.name).join(', ') || 'Không theo cơ sở',
    cac_khoan: [
      noticeLines(row.data.lines, LISTED, isLump(row.data)),
      row.data.surcharge ? `➕ ${surchargeText(row.data.surcharge, row.data.surchargeNote)}` : '',
      isLump(row.data) || row.data.surcharge ? `💰 Tổng: ${formatVND(row.amount)} ₫` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    nguoi_nhan: row.payee,
    so_tien: `${formatVND(row.amount)} ₫`,
    nguoi_gui: creator?.name ?? '',
    ghi_chu: row.note,
  }
}

type Message = PaymentRequestRow['telegramMessages'][number]

/** Người duyệt (khi chờ duyệt) hoặc người chi (khi chờ chi) đã liên kết Telegram. */
async function nextActors(db: DB, row: PaymentRequestRow) {
  const allowed = row.status === 'pending' ? canApprove : canPay
  const linked = await db
    .select({ userId: userProfiles.id, telegramId: userProfiles.telegramUserId })
    .from(userProfiles)
    .where(and(eq(userProfiles.isActive, true), isNotNull(userProfiles.telegramUserId)))
  const found: { userId: string; telegramId: string }[] = []
  for (const { userId, telegramId } of linked) {
    const ctx = await loadAccessContext(db, userId)
    if (ctx && telegramId && allowed(ctx, row)) found.push({ userId, telegramId })
  }
  return found
}

/** Những người chỉ định còn hoạt động và đã liên kết Telegram. */
async function chosenPeople(db: DB, ids: string[]) {
  if (!ids.length) return []
  const rows = await db
    .select({ userId: userProfiles.id, telegramId: userProfiles.telegramUserId })
    .from(userProfiles)
    .where(and(inArray(userProfiles.id, ids), eq(userProfiles.isActive, true)))
  return rows.flatMap((r) => (r.telegramId ? [{ userId: r.userId, telegramId: r.telegramId }] : []))
}

/**
 * Gửi tin của một lúc đến nhóm và người đã chọn trong Cài đặt, Duyệt chi.
 * `extra` là dòng thêm (ai duyệt, lý do từ chối…), đi cùng phần ghi chú.
 */
async function deliver(db: DB, row: PaymentRequestRow, event: NoticeEvent, extra = '', photoBy?: AccessContext) {
  const rule = (await getApprovalSettings(db)).events[event]
  const base = await variablesOf(db, row, NOTICE_HEADINGS[event])
  const variables = { ...base, ghi_chu: [row.note, extra].filter(Boolean).join('\n') }
  const text = renderTelegramTemplate(rule.template || TELEGRAM_EVENT_META[EVENT].defaultTemplate, variables)
  // Tin phiếu đang mở (chờ duyệt, chờ chi) đi kèm ảnh chứng từ; tin kết quả thì không, vì người nhận đã xem rồi.
  // Riêng tin Đã chi đi kèm ảnh biên nhận mà người chi vừa đính, để nhóm thấy bằng chứng đã chi.
  const receipts = event === 'paid'
  const media = photoBy
    ? await readTelegramPhotos(
        db,
        photoBy,
        'payment_request',
        row.id,
        receipts ? (file) => (file.meta as { kind?: string } | null)?.kind === PAID_RECEIPT_KIND : undefined,
      )
    : { photos: [], extra: 0 }
  const photoCaption = telegramPhotoCaption(`${receipts ? 'Biên nhận ' : ''}${row.code} · ${row.title}`, media.extra)
  const decide =
    event === 'pending'
      ? [
          { text: '✅ Duyệt', callback_data: `pr:a:${row.id}:${row.revision}` },
          { text: '❌ Từ chối', callback_data: `pr:r:${row.id}:${row.revision}` },
        ]
      : []
  const messages: Message[] = []
  const send = async (chatId: string, replyMarkup: unknown, messageThreadId?: number | null, protect = true) => {
    const sent = await sendTelegramGroupMessage(db, chatId, text, {
      messageThreadId,
      replyMarkup,
      protectContent: protect,
    })
    if (sent.ok && sent.messageId) messages.push({ chatId: sent.chatId, messageId: sent.messageId })
    return sent.ok
  }

  // Phiếu nội bộ không đăng vào nhóm (trong nhóm có người không được xem); chỉ gửi riêng cho người được xem.
  const internal = !!row.data.internal
  if (!internal && rule.topic && rule.groupId) {
    const group = await findTelegramGroup(db, rule.groupId)
    if (group) {
      if (media.photos.length)
        await sendTelegramPhotos(group.chatId, media.photos, {
          messageThreadId: group.messageThreadId,
          caption: photoCaption,
          protectContent: !group.allowForward,
        })
      await send(group.chatId, markup([decide, openButton(row.id)]), group.messageThreadId, !group.allowForward)
    }
  } else if (!internal && rule.topic) {
    const sent = await dispatchTelegramEvent(db, {
      eventType: EVENT,
      facilityId: row.facilityId,
      text,
      // Đã có mẫu riêng ở đây thì không để mẫu của quy tắc đè lên.
      variables: rule.template ? undefined : variables,
      replyMarkup: markup([decide, openButton(row.id)]),
      photos: media.photos,
      photoCaption,
    })
    messages.push(...sent.messages)
  }

  const recipients = new Map<string, { telegramId: string; buttons: Record<string, string>[][]; photos: boolean }>()
  if (rule.creator) {
    const telegramId = await getUserTelegramId(db, row.createdBy)
    if (telegramId) recipients.set(row.createdBy, { telegramId, buttons: [openButton(row.id)], photos: receipts })
  }
  const actors = event === 'pending' || event === 'approved' ? await nextActors(db, row) : []
  const chosen = await chosenPeople(db, rule.userIds)
  const allowedChosen = []
  for (const person of chosen) {
    if (!internal) allowedChosen.push(person)
    else {
      const ctx = await loadAccessContext(db, person.userId)
      if (ctx && canSeeRequest(ctx, row)) allowedChosen.push(person)
    }
  }
  const people = [...(rule.next ? actors : []), ...allowedChosen]
  for (const { userId, telegramId } of people) {
    // Nút Duyệt, Từ chối chỉ đưa cho người bấm được.
    const mayDecide = actors.some((a) => a.userId === userId)
    recipients.set(userId, { telegramId, buttons: [mayDecide ? decide : [], openButton(row.id)], photos: true })
  }
  let toldCreator = false
  for (const [userId, { telegramId, buttons, photos }] of recipients) {
    if (photos && media.photos.length) await sendTelegramPhotos(telegramId, media.photos, { caption: photoCaption })
    if ((await send(telegramId, markup(buttons))) && userId === row.createdBy) toldCreator = true
  }
  return { rule, messages, toldCreator }
}

/** Tin của phiếu đang mở. Giữ lại id các tin để sau này sửa thành kết quả. */
async function announceOpen(db: DB, row: PaymentRequestRow, photoBy: AccessContext, extra = '') {
  const { messages } = await deliver(db, row, row.status === 'pending' ? 'pending' : 'approved', extra, photoBy)
  await db.update(paymentRequests).set({ telegramMessages: messages }).where(eq(paymentRequests.id, row.id))
  return messages
}

/** Gửi lại tin chờ duyệt. Trả false khi không tin nào tới nơi, lúc đó tin cũ giữ nguyên. */
export async function resendApproval(db: DB, row: PaymentRequestRow, actor: AccessContext): Promise<boolean> {
  const sent = await announceOpen(db, row, actor)
  if (!sent.length) {
    await db
      .update(paymentRequests)
      .set({ telegramMessages: row.telegramMessages })
      .where(eq(paymentRequests.id, row.id))
    return false
  }
  await closeMessages(row, `🔁 ${escape(actor.fullName)} đã gửi lại, xem tin mới bên dưới`)
  return true
}

/** Giá vừa được người duyệt hoặc người chi chỉnh: đóng tin cũ, gửi tin mới theo trạng thái. */
export async function notifyAdjusted(db: DB, id: string, actor: AccessContext): Promise<void> {
  const [found] = await db.select().from(paymentRequests).where(eq(paymentRequests.id, id))
  if (!found) return
  const row = found as PaymentRequestRow
  await closeMessages(row, `✏️ ${escape(actor.fullName)} đã điều chỉnh giá, xem tin mới bên dưới`)
  await announceOpen(db, row, actor)
}

/** Báo phiếu bị trả lại. Người gửi không nhận được tin riêng và nhóm cũng không bật thì nhắc tên trong nhóm. */
async function tellReturned(db: DB, row: PaymentRequestRow, actor: AccessContext) {
  const { rule, toldCreator } = await deliver(db, row, 'returned', `Lý do (${actor.fullName}): ${row.returnReason}`)
  if (!rule.creator || toldCreator || rule.topic || row.data.internal) return
  const telegramId = await getUserTelegramId(db, row.createdBy)
  const [creator] = await db
    .select({ name: userProfiles.fullName })
    .from(userProfiles)
    .where(eq(userProfiles.id, row.createdBy))
  const name = escape(creator?.name ?? 'Người gửi')
  const mention = telegramId ? `<a href="tg://user?id=${telegramId}">${name}</a>` : name
  await dispatchTelegramEvent(db, {
    eventType: EVENT,
    facilityId: row.facilityId,
    text: `${mention}: ↩️ Phiếu <b>${escape(row.code)}</b> (${escape(row.title)}) cần xem lại.\nLý do: ${escape(row.returnReason)}`,
    replyMarkup: markup([openButton(row.id)]),
  })
}

/** Gửi và cập nhật tin Telegram theo trạng thái hiện tại của phiếu. */
export async function notifyRequest(db: DB, id: string, actor: AccessContext): Promise<void> {
  const [found] = await db.select().from(paymentRequests).where(eq(paymentRequests.id, id))
  if (!found) return
  const row = found as PaymentRequestRow
  const by = escape(actor.fullName)
  const forget = () => db.update(paymentRequests).set({ telegramMessages: [] }).where(eq(paymentRequests.id, row.id))
  switch (row.status) {
    case 'pending':
      await closeMessages(row, `✏️ ${by} đã sửa, xem tin mới bên dưới`)
      await announceOpen(db, row, actor)
      break
    case 'approved':
      await closeMessages(row, `✅ Đã duyệt bởi ${by}`)
      await announceOpen(db, row, actor, `Duyệt bởi: ${actor.fullName}`)
      break
    case 'returned':
      await closeMessages(row, `↩️ Bị từ chối (${by}): ${escape(row.returnReason)}`)
      await forget()
      await tellReturned(db, row, actor)
      break
    case 'paid':
      await forget()
      await deliver(db, row, 'paid', `Chi bởi: ${actor.fullName}`, actor)
      break
  }
}

export async function notifyDeleted(row: PaymentRequestRow, actor: AccessContext): Promise<void> {
  await closeMessages(row, `🗑 Đã xoá bởi ${escape(actor.fullName)}`)
}
