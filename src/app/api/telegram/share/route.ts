import '@/modules/registrations'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/db/client'
import { formatDateVN } from '@/domain/dates'
import { ForbiddenError, NotFoundError } from '@/domain/errors'
import { formatPhoneDisplay } from '@/domain/phone'
import { SIGN_STATUS_LABELS } from '@/domain/sign-labels'
import { TENANT_KIND_SHORT_LABELS, type TenantKind } from '@/domain/tenant-kind'
import { readUserId } from '@/lib/supabase/auth-user'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import {
  formatIncidentInlineResult,
  formatLeaseInlineResult,
  formatTenantInlineResult,
  type TelegramInlineArticle,
} from '@/lib/telegram/inline'
import type { TelegramRealtimeEventType } from '@/lib/telegram/notifications'
import { roomCodesByIds } from '@/modules/facilities'
import { getIncident, listLeases } from '@/modules/leasing'
import {
  dispatchTelegramEvent,
  getTelegramBotUsername,
  listEnabledEventTypes,
  loadAccessContext,
} from '@/modules/platform'
import { displayName, getTenant } from '@/modules/tenants'

const shareInput = z.object({
  kind: z.enum(['lease', 'tenant', 'incident']),
  id: z.string().uuid(),
})

const SHARE_EVENT_MAP: Record<z.infer<typeof shareInput>['kind'], TelegramRealtimeEventType> = {
  lease: 'manual_share_lease',
  tenant: 'manual_share_tenant',
  incident: 'manual_share_incident',
}

export async function GET() {
  const supabase = await createSupabaseServerClient()
  const userId = await readUserId(supabase)
  const ctx = userId ? await loadAccessContext(db, userId) : null
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const enabledEventTypes = await listEnabledEventTypes(db)
  return NextResponse.json({ enabledEventTypes })
}

export async function POST(req: Request) {
  const supabase = await createSupabaseServerClient()
  const userId = await readUserId(supabase)
  const ctx = userId ? await loadAccessContext(db, userId) : null
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const parsed = shareInput.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: 'Dữ liệu không hợp lệ' }, { status: 400 })
  }

  const botUsername = getTelegramBotUsername()
  const sender = ctx.fullName || ctx.email
  let article: TelegramInlineArticle | null = null
  let facilityId: string | null = null
  let variables: Record<string, string> = {}

  try {
    if (parsed.data.kind === 'lease') {
      const leases = await listLeases(db, ctx, {})
      const lease = leases.find((l) => l.id === parsed.data.id)
      if (!lease) return NextResponse.json({ error: 'Không tìm thấy hợp đồng' }, { status: 404 })
      facilityId = lease.facilityId
      article = formatLeaseInlineResult(lease, botUsername)
      variables = {
        ma_hop_dong: lease.code,
        phong: lease.roomCode,
        khach_thue: lease.tenantName,
        thoi_han: `${formatDateVN(lease.startDate)} – ${formatDateVN(lease.endDate)}`,
        trang_thai_ky: SIGN_STATUS_LABELS[lease.signStatus] ?? lease.signStatus,
        nguoi_gui: sender,
      }
    } else if (parsed.data.kind === 'tenant') {
      const tenant = await getTenant(db, ctx, parsed.data.id)
      facilityId = tenant.homeFacilityId ?? null
      const name = displayName(tenant)
      article = formatTenantInlineResult(
        {
          id: tenant.id,
          kind: tenant.kind,
          displayName: name,
          phone: tenant.phone,
          visaExpiry: tenant.visaExpiry,
        },
        botUsername,
      )
      variables = {
        ten_khach: name,
        loai_khach: TENANT_KIND_SHORT_LABELS[tenant.kind as TenantKind] ?? tenant.kind,
        sdt: tenant.phone ? formatPhoneDisplay(tenant.phone) : '—',
        han_visa: tenant.visaExpiry ? formatDateVN(tenant.visaExpiry) : '—',
        nguoi_gui: sender,
      }
    } else {
      const incident = await getIncident(db, ctx, parsed.data.id)
      facilityId = incident.facilityId
      const roomCodes = incident.roomId ? await roomCodesByIds(db, ctx, [incident.roomId]) : new Map<string, string>()
      const roomCode = incident.roomId ? (roomCodes.get(incident.roomId) ?? null) : null
      article = formatIncidentInlineResult({ ...incident, roomCode }, botUsername)
      variables = {
        tieu_de: incident.title,
        phong: roomCode ? `Phòng ${roomCode}` : '—',
        trang_thai: incident.status,
        muc_do: incident.priority,
        nguoi_gui: sender,
      }
    }
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof ForbiddenError) {
      return NextResponse.json({ error: 'Không tìm thấy dữ liệu' }, { status: 404 })
    }
    throw e
  }

  const safeSender = sender.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const text = `${article.input_message_content.message_text}\n<i>👤 Gửi bởi: ${safeSender}</i>`
  const res = await dispatchTelegramEvent(db, {
    eventType: SHARE_EVENT_MAP[parsed.data.kind],
    facilityId,
    text,
    variables,
    replyMarkup: article.reply_markup,
    protectContent: true,
  })

  if (res.matched === 0) {
    return NextResponse.json(
      { error: 'Chưa bật quy tắc gửi nhóm cho mục này trong Cài đặt → Thông báo Telegram' },
      { status: 400 },
    )
  }
  if (res.sent === 0 && res.errors.length > 0) {
    return NextResponse.json({ error: res.errors[0] }, { status: 502 })
  }

  return NextResponse.json({ ok: true, sent: res.sent })
}
