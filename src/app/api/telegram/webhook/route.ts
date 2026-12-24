import { createHash, timingSafeEqual } from 'node:crypto'
import '@/modules/registrations'
import { NextResponse } from 'next/server'
import { db } from '@/db/client'
import { can, canView, type AccessContext } from '@/domain/access'
import { diffDays, todayVN } from '@/domain/dates'
import { destinationLabel, topicTitle } from '@/lib/telegram/destination'
import { getServerEnv } from '@/lib/env'
import { runOperation } from '@/lib/operation'
import {
  buildTelegramDeepLink,
  formatIncidentDetailCard,
  formatIncidentInlineResult,
  formatInvoiceDetailCard,
  formatLeaseDetailCard,
  formatLeaseInlineResult,
  formatRoomDetailCard,
  formatTenantDetailCard,
  formatTenantInlineResult,
  parseInlineQuery,
  type TelegramInlineArticle,
} from '@/lib/telegram/inline'
import { listFacilities, roomCodesByIds } from '@/modules/facilities'
import {
  INVOICE_STATUS_LABELS,
  getIncident,
  getInvoiceDetail,
  getLease,
  getRoomDetail,
  listIncidents,
  listInvoices,
  listLeaseOccupants,
  listLeases,
  listRoomsWithStatus,
} from '@/modules/leasing'
import { CORRECTION_CALLBACK_PREFIX, handleCorrectionCallback, handleCorrectionReply } from '@/modules/hr-attendance'
import { ADVANCE_CALLBACK_PREFIX, handleAdvanceCallback, handleAdvanceReply } from '@/modules/hr-payroll'
import { handlePaymentCallback, handlePaymentReply, PAYMENT_CALLBACK_PREFIX } from '@/modules/payments'
import {
  findUserByTelegramId,
  loadAccessContext,
  migrateTelegramChat,
  renameTelegramDestinations,
  upsertTelegramGroupFromWebhook,
} from '@/modules/platform'
import { displayName, getTenant, searchTenants } from '@/modules/tenants'
import { userNamesByIds } from '@/modules/users'

type KindCode = 'c' | 't' | 'i' | 'b' | 'p'

type TelegramUpdate = {
  inline_query?: {
    id: string
    from?: { id: number | string }
    query?: string
  }
  message?: {
    from?: { id: number | string }
    chat?: { id: number; type?: string; title?: string }
    message_thread_id?: number
    /** Chỉ true khi tin nằm trong topic; trả lời tin ở nhóm thường cũng có `message_thread_id`. */
    is_topic_message?: boolean
    migrate_to_chat_id?: number
    new_chat_title?: string
    forum_topic_edited?: { name?: string }
    reply_to_message?: { message_id?: number; forum_topic_created?: { name?: string } }
    text?: string
  }
  callback_query?: {
    id: string
    from?: { id: number | string }
    data?: string
    message?: {
      message_id: number
      chat?: { id: number; type?: string }
      message_thread_id?: number
      is_topic_message?: boolean
    }
  }
}

let cachedBotUsername: string | null = null

async function resolveBotUsername(botToken: string, configured?: string): Promise<string | null> {
  if (configured?.trim()) return configured.replace(/^@/, '').trim()
  if (cachedBotUsername) return cachedBotUsername
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`)
    const data = (await res.json()) as { ok?: boolean; result?: { username?: string } }
    if (data.ok && data.result?.username) {
      cachedBotUsername = data.result.username
      return cachedBotUsername
    }
  } catch {
    // Bỏ qua nếu không gọi được getMe; thẻ vẫn gửi được không cần nút deep-link.
  }
  return null
}

function getPublicOrigin(req: Request): string {
  const env = getServerEnv()
  const configured = env.appUrl?.trim()
  if (configured) {
    try {
      return new URL(configured).origin
    } catch {
      // Bỏ qua nếu cấu hình URL không hợp lệ.
    }
  }
  const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()
  if (vercelUrl) {
    return vercelUrl.startsWith('http') ? vercelUrl : `https://${vercelUrl}`
  }
  return new URL(req.url).origin
}

function safeSecretEqual(a: string | null | undefined, b: string): boolean {
  if (!a) return false
  const digestA = createHash('sha256').update(a).digest()
  const digestB = createHash('sha256').update(b).digest()
  return timingSafeEqual(digestA, digestB)
}

async function callTelegram(botToken: string, method: string, payload: Record<string, unknown>) {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    console.error(`Telegram ${method} failed:`, res.status, await res.text())
  }
}

/** Hỏi lý do từ chối: Telegram mở sẵn ô trả lời cho đúng người vừa bấm. Trả về id tin hỏi. */
async function sendReasonPrompt(
  botToken: string,
  cb: NonNullable<TelegramUpdate['callback_query']>,
  subject: string,
): Promise<number | null> {
  const message = cb.message
  if (!message?.chat?.id || !cb.from?.id) return null
  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chat_id: message.chat.id,
      ...(message.is_topic_message && message.message_thread_id
        ? { message_thread_id: message.message_thread_id }
        : {}),
      text: `<a href="tg://user?id=${cb.from.id}">Bạn</a> đang từ chối ${subject}. Trả lời tin này bằng lý do.`,
      parse_mode: 'HTML',
      reply_markup: { force_reply: true, selective: true, input_field_placeholder: 'Lý do từ chối' },
    }),
  })
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: { message_id?: number } }
  return data.ok ? (data.result?.message_id ?? null) : null
}

function chunkButtons<T>(items: T[], size: number): T[][] {
  const rows: T[][] = []
  for (let idx = 0; idx < items.length; idx += size) rows.push(items.slice(idx, idx + size))
  return rows
}

const KIND_TITLES: Record<KindCode, string> = {
  c: '📄 Hợp đồng',
  t: '👤 Khách hàng',
  i: '⚠️ Sự cố',
  b: '🧾 Hoá đơn',
  p: '🚪 Trạng thái phòng',
}

const DEFAULT_FILTER: Record<KindCode, string> = {
  c: 'a',
  t: 'a',
  i: 'o',
  b: 'u',
  p: 'a',
}

function mainMenuPayload(origin: string, isHttps: boolean) {
  const keyboard: Array<Array<Record<string, unknown>>> = [
    [
      { text: '📄 Hợp đồng', callback_data: 'f:c' },
      { text: '👤 Khách hàng', callback_data: 'f:t' },
    ],
    [
      { text: '⚠️ Sự cố', callback_data: 'f:i' },
      { text: '🧾 Hoá đơn', callback_data: 'f:b' },
    ],
    [{ text: '🚪 Trạng thái phòng', callback_data: 'f:p' }],
  ]
  if (isHttps) {
    keyboard.push([{ text: '🚀 Mở ứng dụng Siris', web_app: { url: `${origin}/` } }])
  }
  return {
    text: 'Chọn mục cần tra cứu theo từng bước:',
    reply_markup: { inline_keyboard: keyboard },
  }
}

function hasKindPermission(ctx: AccessContext, kind: KindCode): boolean {
  if (kind === 'i') return canView(ctx, 'incidents')
  if (kind === 'b') return canView(ctx, 'invoices')
  if (kind === 'p') return true
  if (kind === 't') return canView(ctx, 'tenants')
  return canView(ctx, 'contracts')
}

function filterTabsFor(kind: KindCode): Array<{ code: string; label: string }> {
  if (kind === 'c') {
    return [
      { code: 'a', label: 'Hiệu lực' },
      { code: 'e', label: 'Sắp hết hạn' },
      { code: 'u', label: 'Chưa ký' },
    ]
  }
  if (kind === 'i') {
    return [
      { code: 'o', label: 'Chưa xong' },
      { code: 'a', label: 'Tất cả' },
    ]
  }
  if (kind === 'b') {
    return [
      { code: 'u', label: 'Chưa thu' },
      { code: 'a', label: 'Tất cả' },
    ]
  }
  if (kind === 'p') {
    return [
      { code: 'a', label: 'Tất cả' },
      { code: 'v', label: 'Trống' },
      { code: 'o', label: 'Đang ở' },
      { code: 'd', label: 'Cọc' },
    ]
  }
  return []
}

async function facilityCounts(ctx: AccessContext, kind: KindCode): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  const bump = (fid: string) => counts.set(fid, (counts.get(fid) ?? 0) + 1)

  if (kind === 'c' || kind === 't') {
    const leases = await listLeases(db, ctx, { status: 'active' })
    for (const l of leases) bump(l.facilityId)
  } else if (kind === 'i') {
    const incidents = await listIncidents(db, ctx, {})
    for (const inc of incidents) {
      if (inc.status === 'new' || inc.status === 'in_progress') bump(inc.facilityId)
    }
  } else if (kind === 'b') {
    const invoices = await listInvoices(db, ctx, { status: 'open' })
    for (const inv of invoices) bump(inv.facilityId)
  } else {
    const rooms = await listRoomsWithStatus(db, ctx, {})
    for (const r of rooms) bump(r.facilityId)
  }
  return counts
}

async function renderRoomsPage(
  ctx: AccessContext,
  kind: KindCode,
  facilityId: string,
  facilityName: string,
  page: number,
  filter: string,
  backToFacilities: boolean,
) {
  const PAGE_SIZE = 12
  const today = todayVN()
  let buttons: Array<{ text: string; callback_data: string }> = []

  if (kind === 'c') {
    const all = (await listLeases(db, ctx, { status: 'active' }))
      .filter((l) => l.facilityId === facilityId)
      .sort((a, b) => a.roomCode.localeCompare(b.roomCode, 'vi'))
    const filtered =
      filter === 'e'
        ? all.filter((l) => diffDays(today, l.endDate) <= 30)
        : filter === 'u'
          ? all.filter((l) => l.signStatus !== 'signed')
          : all
    buttons = filtered.map((l) => ({
      text: `P.${l.roomCode}`,
      callback_data: `v:c:${l.id}`,
    }))
  } else if (kind === 't') {
    const leases = (await listLeases(db, ctx, { status: 'active' }))
      .filter((l) => l.facilityId === facilityId)
      .sort((a, b) => a.roomCode.localeCompare(b.roomCode, 'vi'))
    if (leases.length > 0) {
      buttons = leases.map((l) => ({
        text: `P.${l.roomCode} · ${l.tenantName.slice(0, 14)}`,
        callback_data: `v:t:${l.tenantId}`,
      }))
    } else {
      const tenants = await searchTenants(db, ctx, { facilityId, limit: 24 })
      buttons = tenants.map((t) => ({
        text: displayName(t).slice(0, 22),
        callback_data: `v:t:${t.id}`,
      }))
    }
  } else if (kind === 'i') {
    const all = (await listIncidents(db, ctx, { facilityId })).filter((x) => x.status !== 'cancelled')
    const filtered = filter === 'o' ? all.filter((x) => x.status === 'new' || x.status === 'in_progress') : all
    const roomIds = filtered.map((x) => x.roomId).filter((x): x is string => !!x)
    const roomCodes = roomIds.length ? await roomCodesByIds(db, ctx, roomIds) : new Map<string, string>()
    buttons = filtered
      .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done'))
      .map((inc) => {
        const room = inc.roomId ? roomCodes.get(inc.roomId) : undefined
        const prefix = room ? `P.${room} · ` : ''
        return {
          text: `${prefix}${inc.title}`.slice(0, 32),
          callback_data: `v:i:${inc.id}`,
        }
      })
  } else if (kind === 'b') {
    const invoices = await listInvoices(db, ctx, {
      facilityId,
      ...(filter === 'u' ? { status: 'open' as const } : {}),
    })
    buttons = invoices.map((inv) => ({
      text: `P.${inv.roomCode} · ${inv.code}`,
      callback_data: `v:b:${inv.id}`,
    }))
  } else {
    const rooms = (await listRoomsWithStatus(db, ctx, { facilityId })).sort((a, b) =>
      a.code.localeCompare(b.code, 'vi'),
    )
    const filtered =
      filter === 'v'
        ? rooms.filter((r) => r.status === 'vacant')
        : filter === 'o'
          ? rooms.filter((r) => r.status === 'occupied')
          : filter === 'd'
            ? rooms.filter((r) => r.status === 'deposited')
            : rooms
    buttons = filtered.map((r) => {
      const icon = r.status === 'vacant' ? '🟢' : r.status === 'deposited' ? '🟡' : '🔵'
      return {
        text: `${icon} P.${r.code}`,
        callback_data: `v:p:${r.id}`,
      }
    })
  }

  const totalPages = Math.max(1, Math.ceil(buttons.length / PAGE_SIZE))
  const safePage = Math.max(0, Math.min(page, totalPages - 1))
  const slice = buttons.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)

  const keyboard: Array<Array<Record<string, unknown>>> = []
  const tabs = filterTabsFor(kind)
  if (tabs.length > 0) {
    keyboard.push(
      tabs.map((t) => ({
        text: t.code === filter ? `• ${t.label}` : t.label,
        callback_data: `r:${kind}:${facilityId}:0:${t.code}`,
      })),
    )
  }

  const cols = kind === 'c' || kind === 'p' ? 3 : 2
  keyboard.push(...chunkButtons(slice, cols))

  if (totalPages > 1) {
    const nav: Array<Record<string, unknown>> = []
    if (safePage > 0) nav.push({ text: '◀️ Trước', callback_data: `r:${kind}:${facilityId}:${safePage - 1}:${filter}` })
    if (safePage < totalPages - 1)
      nav.push({ text: 'Tiếp ▶️', callback_data: `r:${kind}:${facilityId}:${safePage + 1}:${filter}` })
    if (nav.length) keyboard.push(nav)
  }

  const footer: Array<Record<string, unknown>> = []
  if (backToFacilities) footer.push({ text: '⬅️ Chọn toà khác', callback_data: `f:${kind}` })
  footer.push({ text: '🏠 Menu', callback_data: 'm' })
  keyboard.push(footer)

  const header =
    slice.length > 0
      ? `${KIND_TITLES[kind]} · 🏢 ${facilityName} (${buttons.length} mục, trang ${safePage + 1}/${totalPages}):`
      : `${KIND_TITLES[kind]} · 🏢 ${facilityName} — Không có mục nào.`

  return { text: header, reply_markup: { inline_keyboard: keyboard } }
}

async function handleCallbackQuery(
  req: Request,
  botToken: string,
  botUsername: string | null,
  cb: NonNullable<TelegramUpdate['callback_query']>,
) {
  const fromId = cb.from?.id
  const chatId = cb.message?.chat?.id
  const messageId = cb.message?.message_id
  const data = cb.data ?? 'm'

  if (!fromId || !chatId || !messageId) {
    await callTelegram(botToken, 'answerCallbackQuery', { callback_query_id: cb.id })
    return
  }

  const profile = await findUserByTelegramId(db, String(fromId))
  const ctx = profile && profile.isActive ? await loadAccessContext(db, profile.id) : null
  if (!ctx) {
    await callTelegram(botToken, 'answerCallbackQuery', {
      callback_query_id: cb.id,
      text: 'Vui lòng mở ứng dụng Siris để liên kết tài khoản trước.',
      show_alert: true,
    })
    return
  }

  if (data.startsWith(PAYMENT_CALLBACK_PREFIX)) {
    const result = await handlePaymentCallback(db, ctx, data, String(chatId), (code) =>
      sendReasonPrompt(botToken, cb, `phiếu ${code}`),
    )
    await callTelegram(botToken, 'answerCallbackQuery', {
      callback_query_id: cb.id,
      text: result.text,
      show_alert: result.alert,
    })
    return
  }

  if (data.startsWith(CORRECTION_CALLBACK_PREFIX)) {
    const result = await handleCorrectionCallback(db, ctx, data, String(chatId), (subject) =>
      sendReasonPrompt(botToken, cb, subject),
    )
    await callTelegram(botToken, 'answerCallbackQuery', {
      callback_query_id: cb.id,
      text: result.text,
      show_alert: result.alert,
    })
    return
  }

  if (data.startsWith(ADVANCE_CALLBACK_PREFIX)) {
    const result = await handleAdvanceCallback(db, ctx, data, String(chatId), (subject) =>
      sendReasonPrompt(botToken, cb, subject),
    )
    await callTelegram(botToken, 'answerCallbackQuery', {
      callback_query_id: cb.id,
      text: result.text,
      show_alert: result.alert,
    })
    return
  }

  const origin = getPublicOrigin(req)
  const isHttps = origin.startsWith('https://')

  if (data === 'm') {
    await callTelegram(botToken, 'editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      ...mainMenuPayload(origin, isHttps),
    })
    await callTelegram(botToken, 'answerCallbackQuery', { callback_query_id: cb.id })
    return
  }

  if (data.startsWith('f:')) {
    const kind = data.slice(2) as KindCode
    if (!hasKindPermission(ctx, kind)) {
      await callTelegram(botToken, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: 'Bạn không có quyền xem mục này.',
        show_alert: true,
      })
      return
    }
    const [facilities, counts] = await Promise.all([listFacilities(db, ctx), facilityCounts(ctx, kind)])
    if (facilities.length === 1) {
      const pageView = await renderRoomsPage(
        ctx,
        kind,
        facilities[0].id,
        facilities[0].name,
        0,
        DEFAULT_FILTER[kind],
        false,
      )
      await callTelegram(botToken, 'editMessageText', {
        chat_id: chatId,
        message_id: messageId,
        ...pageView,
      })
    } else {
      const facButtons = facilities.map((f) => ({
        text: `🏢 ${f.name} (${counts.get(f.id) ?? 0})`,
        callback_data: `r:${kind}:${f.id}:0:${DEFAULT_FILTER[kind]}`,
      }))
      const keyboard = [...chunkButtons(facButtons, 2), [{ text: '⬅️ Quay lại', callback_data: 'm' }]]
      await callTelegram(botToken, 'editMessageText', {
        chat_id: chatId,
        message_id: messageId,
        text: `${KIND_TITLES[kind]} — Chọn toà / cơ sở:`,
        reply_markup: { inline_keyboard: keyboard },
      })
    }
    await callTelegram(botToken, 'answerCallbackQuery', { callback_query_id: cb.id })
    return
  }

  if (data.startsWith('r:')) {
    const [, kindRaw, facilityId, pageRaw, filterRaw] = data.split(':')
    const kind = kindRaw as KindCode
    if (!hasKindPermission(ctx, kind)) {
      await callTelegram(botToken, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: 'Bạn không có quyền xem mục này.',
        show_alert: true,
      })
      return
    }
    const facilities = await listFacilities(db, ctx)
    const facilityName = facilities.find((f) => f.id === facilityId)?.name ?? ''
    const pageView = await renderRoomsPage(
      ctx,
      kind,
      facilityId,
      facilityName,
      Number(pageRaw) || 0,
      filterRaw || DEFAULT_FILTER[kind],
      facilities.length > 1,
    )
    await callTelegram(botToken, 'editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      ...pageView,
    })
    await callTelegram(botToken, 'answerCallbackQuery', { callback_query_id: cb.id })
    return
  }

  if (data.startsWith('v:')) {
    const [, kindRaw, entityId] = data.split(':')
    const kind = kindRaw as KindCode
    if (!hasKindPermission(ctx, kind)) {
      await callTelegram(botToken, 'answerCallbackQuery', {
        callback_query_id: cb.id,
        text: 'Bạn không có quyền xem mục này.',
        show_alert: true,
      })
      return
    }

    const facilities = await listFacilities(db, ctx)
    const facName = new Map(facilities.map((f) => [f.id, f.name]))

    let messageText = 'Không tìm thấy dữ liệu.'
    let startParam = 'home'
    let backCallback = `f:${kind}`
    const extraButtons: Array<Record<string, unknown>> = []

    if (kind === 'c') {
      const lease = await getLease(db, ctx, entityId).catch(() => null)
      if (lease) {
        const occupants = lease.occupantIds.length
          ? await listLeaseOccupants(db, ctx, lease.facilityId, lease.occupantIds).catch(() => [])
          : []
        messageText = formatLeaseDetailCard({
          code: lease.code,
          legacyCode: lease.legacyCode,
          roomCode: lease.roomCode,
          facilityName: facName.get(lease.facilityId),
          tenantName: lease.tenantName,
          occupantCount: lease.occupantCount,
          occupantNames: occupants.map((o) => o.name),
          startDate: lease.startDate,
          endDate: lease.terms.endDate,
          billingCycleMonths: lease.terms.billingCycleMonths ?? lease.billingCycleMonths,
          monthlyRent: lease.terms.monthlyRent,
          depositAmount: lease.terms.depositAmount,
          signStatus: lease.signStatus,
          status: lease.status,
          fees: lease.fees,
          note: lease.note,
        })
        startParam = `con_${lease.id}`
        backCallback = `r:c:${lease.facilityId}:0:a`
        extraButtons.push({ text: '👤 Xem khách thuê', callback_data: `v:t:${lease.tenantId}` })
      }
    } else if (kind === 't') {
      const tenant = await getTenant(db, ctx, entityId).catch(() => null)
      if (tenant) {
        const activeLease = (await listLeases(db, ctx, { status: 'active', tenantId: tenant.id }))[0]
        messageText = formatTenantDetailCard({
          kind: tenant.kind,
          displayName: displayName(tenant),
          phone: tenant.phone,
          email: tenant.email,
          dateOfBirth: tenant.dateOfBirth,
          nationality: tenant.nationality,
          visaType: tenant.visaType,
          visaExpiry: tenant.visaExpiry,
          passportExpiry: tenant.passportExpiry,
          companyName: tenant.companyName,
          representative: tenant.representative,
          contactPerson: tenant.contactPerson,
          permanentAddress: tenant.permanentAddress,
          note: tenant.note,
          activeRoom: activeLease
            ? {
                roomCode: activeLease.roomCode,
                facilityName: facName.get(activeLease.facilityId),
                leaseCode: activeLease.code,
                endDate: activeLease.endDate,
                monthlyRent: activeLease.monthlyRent,
              }
            : null,
        })
        startParam = `ten_${tenant.id}`
        if (activeLease) {
          backCallback = `r:t:${activeLease.facilityId}:0:a`
          extraButtons.push({ text: '📄 Xem hợp đồng', callback_data: `v:c:${activeLease.id}` })
        } else if (tenant.homeFacilityId) {
          backCallback = `r:t:${tenant.homeFacilityId}:0:a`
        }
      }
    } else if (kind === 'i') {
      const incident = await getIncident(db, ctx, entityId).catch(() => null)
      if (incident) {
        const [roomCodes, assignees] = await Promise.all([
          incident.roomId ? roomCodesByIds(db, ctx, [incident.roomId]) : Promise.resolve(new Map<string, string>()),
          incident.assigneeId
            ? userNamesByIds(db, ctx, [incident.assigneeId])
            : Promise.resolve(new Map<string, string>()),
        ])
        messageText = formatIncidentDetailCard({
          ...incident,
          facilityName: facName.get(incident.facilityId),
          roomCode: incident.roomId ? (roomCodes.get(incident.roomId) ?? null) : null,
          assigneeName: incident.assigneeId ? (assignees.get(incident.assigneeId) ?? null) : null,
        })
        startParam = `inc_${incident.id}`
        backCallback = `r:i:${incident.facilityId}:0:o`
      }
    } else if (kind === 'b') {
      const detail = await getInvoiceDetail(db, ctx, entityId).catch(() => null)
      if (detail) {
        const { invoice } = detail
        messageText = formatInvoiceDetailCard({
          code: invoice.code,
          kind: invoice.kind,
          roomCode: detail.roomCode,
          facilityName: facName.get(invoice.facilityId),
          tenantName: detail.tenantName,
          leaseCode: detail.leaseCode,
          periodStart: invoice.periodStart,
          periodEnd: invoice.periodEnd,
          issueDate: invoice.issueDate,
          dueDate: invoice.dueDate,
          total: detail.total,
          paid: detail.paid,
          stateLabel: INVOICE_STATUS_LABELS[detail.state as keyof typeof INVOICE_STATUS_LABELS] ?? String(detail.state),
          note: invoice.note,
          lines: detail.lines,
          payments: detail.payments,
        })
        startParam = `inv_${invoice.id}`
        backCallback = `r:b:${invoice.facilityId}:0:u`
        if (canView(ctx, 'contracts')) {
          extraButtons.push({ text: '📄 Xem hợp đồng', callback_data: `v:c:${invoice.leaseId}` })
        }
      }
    } else {
      const detail = await getRoomDetail(db, ctx, entityId).catch(() => null)
      if (detail) {
        const { room, lease } = detail
        messageText = formatRoomDetailCard({
          code: room.code,
          facilityName: facName.get(room.facilityId),
          status: detail.status,
          floor: room.floor,
          roomType: room.roomType,
          areaM2: room.areaM2,
          capacity: room.capacity,
          beds: room.beds,
          baseRent: room.listPrice,
          monthlyRent: lease?.terms.monthlyRent ?? null,
          leaseCode: lease?.code ?? null,
          tenantName: lease?.tenantName ?? null,
          occupants: lease?.occupants.map((o) => o.name).filter((n): n is string => Boolean(n)),
          leaseStartDate: lease?.startDate ?? null,
          leaseEndDate: lease?.terms.endDate ?? null,
          depositBalance: lease?.terms.depositAmount ?? null,
          amenities: detail.amenities.map((a) => a.name),
          note: room.note,
        })
        startParam = `room_${room.id}`
        backCallback = `r:p:${room.facilityId}:0:a`
        if (lease && canView(ctx, 'contracts')) {
          extraButtons.push({ text: '📄 Xem hợp đồng', callback_data: `v:c:${lease.id}` })
        }
      }
    }

    const deepLink = buildTelegramDeepLink(botUsername, startParam)
    const keyboard: Array<Array<Record<string, unknown>>> = []
    if (deepLink) keyboard.push([{ text: '🚀 Mở chi tiết trong Siris', url: deepLink }])
    if (extraButtons.length) keyboard.push(extraButtons)
    keyboard.push([
      { text: '⬅️ Danh sách', callback_data: backCallback },
      { text: '🏠 Menu', callback_data: 'm' },
    ])

    await callTelegram(botToken, 'editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text: messageText,
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: keyboard },
    })
    await callTelegram(botToken, 'answerCallbackQuery', { callback_query_id: cb.id })
  }
}

export function POST(req: Request) {
  // Duyệt, chi từ nút Telegram cũng là một thao tác có mã riêng.
  return runOperation(() => handleUpdate(req))
}

async function handleUpdate(req: Request) {
  const env = getServerEnv()
  if (!env.telegramWebhookSecret) {
    return NextResponse.json({ ok: false, error: 'Webhook chưa cấu hình secret' }, { status: 503 })
  }
  const secret = req.headers.get('x-telegram-bot-api-secret-token')
  if (!safeSecretEqual(secret, env.telegramWebhookSecret)) {
    return NextResponse.json({ ok: false }, { status: 401 })
  }

  let update: TelegramUpdate
  try {
    update = (await req.json()) as TelegramUpdate
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 })
  }

  const botToken = env.telegramBotToken
  if (!botToken) return NextResponse.json({ ok: true })

  const origin = getPublicOrigin(req)
  const isHttps = origin.startsWith('https://')

  if (update.callback_query) {
    const botUsername = await resolveBotUsername(botToken, env.telegramBotUsername)
    await handleCallbackQuery(req, botToken, botUsername, update.callback_query)
    return NextResponse.json({ ok: true })
  }

  if (update.message?.chat?.id) {
    const chat = update.message.chat
    if (update.message.migrate_to_chat_id) {
      await migrateTelegramChat(db, String(chat.id), String(update.message.migrate_to_chat_id))
      return NextResponse.json({ ok: true })
    }
    const chatName = update.message.new_chat_title?.trim()
    const editedName = update.message.forum_topic_edited?.name?.trim()
    const editedThread = update.message.message_thread_id
    if (chatName || (editedName && editedThread)) {
      await renameTelegramDestinations(db, String(chat.id), {
        chatName,
        topic: editedName && editedThread ? { threadId: editedThread, name: editedName } : undefined,
      })
      return NextResponse.json({ ok: true })
    }
    const text = (update.message.text ?? '').trim()
    const threadId = update.message.is_topic_message ? (update.message.message_thread_id ?? null) : null
    const topicName = (threadId && update.message.reply_to_message?.forum_topic_created?.name?.trim()) || ''

    const repliedTo = update.message.reply_to_message?.message_id
    if (repliedTo && text && update.message.from?.id) {
      const profile = await findUserByTelegramId(db, String(update.message.from.id))
      const ctx = profile && profile.isActive ? await loadAccessContext(db, profile.id) : null
      const answer = ctx
        ? ((await handlePaymentReply(db, ctx, String(chat.id), repliedTo, text)) ??
          (await handleCorrectionReply(db, ctx, String(chat.id), repliedTo, text)) ??
          (await handleAdvanceReply(db, ctx, String(chat.id), repliedTo, text)))
        : null
      if (answer) {
        await callTelegram(botToken, 'sendMessage', {
          chat_id: chat.id,
          ...(threadId ? { message_thread_id: threadId } : {}),
          text: answer,
        })
        return NextResponse.json({ ok: true })
      }
    }

    if (text.startsWith('/connect') || text.startsWith('/ketnoi')) {
      if (chat.type === 'private') {
        await callTelegram(botToken, 'sendMessage', {
          chat_id: chat.id,
          text: 'Hãy thêm bot vào nhóm Telegram cần nhận thông báo, sau đó gõ /connect ngay trong nhóm đó.',
        })
        return NextResponse.json({ ok: true })
      }
      const fromId = update.message.from?.id
      const profile = fromId ? await findUserByTelegramId(db, String(fromId)) : null
      const ctx = profile && profile.isActive ? await loadAccessContext(db, profile.id) : null
      if (!ctx || !can(ctx, 'settings')) {
        await callTelegram(botToken, 'sendMessage', {
          chat_id: chat.id,
          ...(threadId ? { message_thread_id: threadId } : {}),
          text: 'Chỉ quản trị viên có quyền Cài đặt (và đã liên kết Telegram với Siris) mới kết nối được nhóm.',
        })
        return NextResponse.json({ ok: true })
      }
      const saved = await upsertTelegramGroupFromWebhook(db, {
        chatId: String(chat.id),
        messageThreadId: threadId,
        title: topicTitle(chat.title?.trim() || `Nhóm ${chat.id}`, topicName),
        chatType: chat.type || 'group',
      })
      await callTelegram(botToken, 'sendMessage', {
        chat_id: chat.id,
        ...(threadId ? { message_thread_id: threadId } : {}),
        text: `✅ Đã kết nối ${destinationLabel(saved)} với Siris.\n${threadId ? 'Tin sẽ gửi riêng vào topic này.' : 'Tin sẽ gửi vào mục chung của nhóm. Muốn gửi vào một topic, mở topic đó rồi gõ /connect.'}\nVào Cài đặt → Thông báo Telegram trên Siris để chọn loại thông báo.`,
      })
      return NextResponse.json({ ok: true })
    }

    if (text.startsWith('/start') || text.startsWith('/menu')) {
      await callTelegram(botToken, 'sendMessage', {
        chat_id: chat.id,
        ...(threadId ? { message_thread_id: threadId } : {}),
        ...mainMenuPayload(origin, isHttps),
      })
    }
    return NextResponse.json({ ok: true })
  }

  const iq = update.inline_query
  if (!iq || !iq.from?.id) {
    return NextResponse.json({ ok: true })
  }

  const profile = await findUserByTelegramId(db, String(iq.from.id))
  const ctx = profile && profile.isActive ? await loadAccessContext(db, profile.id) : null

  if (!ctx) {
    await callTelegram(botToken, 'answerInlineQuery', {
      inline_query_id: iq.id,
      results: [],
      is_personal: true,
      cache_time: 5,
      ...(isHttps
        ? {
            button: {
              text: 'Mở Siris để liên kết tài khoản',
              web_app: { url: `${origin}/login` },
            },
          }
        : {}),
    })
    return NextResponse.json({ ok: true })
  }

  const { scope, q } = parseInlineQuery(iq.query ?? '')
  const keyword = q.toLocaleLowerCase('vi')
  const wantContracts = (scope === 'all' || scope === 'contracts') && canView(ctx, 'contracts')
  const wantTenants = (scope === 'all' || scope === 'tenants') && canView(ctx, 'tenants')
  const wantIncidents = (scope === 'all' || scope === 'incidents') && canView(ctx, 'incidents')

  const [botUsername, leases, tenantRows, incidentRows] = await Promise.all([
    resolveBotUsername(botToken, env.telegramBotUsername),
    wantContracts ? listLeases(db, ctx, {}) : Promise.resolve([]),
    wantTenants
      ? searchTenants(db, ctx, { q: q || undefined, limit: scope === 'tenants' ? 15 : 5 })
      : Promise.resolve([]),
    wantIncidents ? listIncidents(db, ctx) : Promise.resolve([]),
  ])

  const results: TelegramInlineArticle[] = []

  if (wantContracts) {
    const filteredLeases = leases
      .filter(
        (l) =>
          !keyword ||
          [l.code, l.roomCode, l.tenantName, l.legacyCode].some((v) => v?.toLocaleLowerCase('vi').includes(keyword)),
      )
      .sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active'))
      .slice(0, scope === 'contracts' ? 15 : 5)

    for (const l of filteredLeases) results.push(formatLeaseInlineResult(l, botUsername))
  }

  if (wantTenants) {
    for (const t of tenantRows) {
      results.push(
        formatTenantInlineResult(
          {
            id: t.id,
            kind: t.kind,
            displayName: displayName(t),
            phone: t.phone,
            visaExpiry: t.visaExpiry,
          },
          botUsername,
        ),
      )
    }
  }

  if (wantIncidents) {
    const filteredIncidents = incidentRows
      .filter((i) => !keyword || [i.title, i.description].some((v) => v?.toLocaleLowerCase('vi').includes(keyword)))
      .sort(
        (a, b) =>
          Number(a.status === 'done' || a.status === 'cancelled') -
          Number(b.status === 'done' || b.status === 'cancelled'),
      )
      .slice(0, scope === 'incidents' ? 15 : 5)

    for (const inc of filteredIncidents) results.push(formatIncidentInlineResult(inc, botUsername))
  }

  await callTelegram(botToken, 'answerInlineQuery', {
    inline_query_id: iq.id,
    results: results.slice(0, 15),
    is_personal: true,
    cache_time: 10,
    ...(isHttps
      ? {
          button: {
            text: 'Mở Siris để lọc & xem đầy đủ',
            web_app: { url: `${origin}/` },
          },
        }
      : {}),
  })

  return NextResponse.json({ ok: true })
}
