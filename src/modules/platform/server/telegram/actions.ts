'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import type { MemberTemplateCode } from '@/lib/telegram/member-messages'
import type { TelegramNotificationEventType } from '@/lib/telegram/notifications'
import { getAccessContext } from '../session'
import {
  deleteNotificationRule,
  deleteTelegramGroup,
  saveMemberTemplate,
  saveNotificationRule,
  sendTestGroupMessage,
  toggleNotificationRule,
  upsertTelegramGroup,
} from '../telegram-notifications'
import { listShareDestinations, saveTelegramShareSettings, shareRecordToTelegram } from './share'

export async function saveTelegramGroupAction(input: {
  id?: string
  chatId: string
  messageThreadId?: number | null
  title: string
  chatType?: string
  allowForward?: boolean
}) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const row = await upsertTelegramGroup(db, ctx, input)
    revalidatePath('/settings')
    return row
  })
}

export async function deleteTelegramGroupAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteTelegramGroup(db, ctx, id)
    revalidatePath('/settings')
    return {}
  })
}

export async function testTelegramGroupAction(groupId: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await sendTestGroupMessage(db, ctx, groupId)
    return {}
  })
}

export async function saveTelegramRuleAction(input: {
  id?: string
  name: string
  eventType: TelegramNotificationEventType
  groupId?: string | null
  userIds?: string[]
  facilityIds?: string[]
  enabled?: boolean
  scheduleTime?: string | null
  scheduleDate?: string | null
  scheduleDays?: number[] | null
  messageTemplate?: string | null
}) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const row = await saveNotificationRule(db, ctx, input)
    revalidatePath('/settings')
    return row
  })
}

export async function saveMemberTemplateAction(input: { code: MemberTemplateCode; template: string | null }) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await saveMemberTemplate(db, ctx, input)
    revalidatePath('/settings')
    return {}
  })
}

export async function toggleTelegramRuleAction(id: string, enabled: boolean) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await toggleNotificationRule(db, ctx, id, enabled)
    revalidatePath('/settings')
    return {}
  })
}

export async function deleteTelegramRuleAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteNotificationRule(db, ctx, id)
    revalidatePath('/settings')
    return {}
  })
}

export async function listTelegramShareDestinationsAction(path?: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => listShareDestinations(db, ctx, path))
}

export async function shareRecordToTelegramAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(() => shareRecordToTelegram(db, ctx, input))
}

export async function saveTelegramShareSettingsAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const saved = await saveTelegramShareSettings(db, ctx, input)
    revalidatePath('/settings')
    revalidatePath('/', 'layout')
    return saved
  })
}
