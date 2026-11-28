'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import {
  cancelShortTermStay,
  changeShortTermStayRoom,
  checkoutShortTermStay,
  createShortTermStay,
  deleteShortTermStay,
  removeShortTermGuest,
  updateShortTermStayContact,
  updateShortTermStayDates,
  upsertShortTermGuest,
} from './service'

export async function createShortTermStayAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await createShortTermStay(db, ctx, input)
    revalidatePath('/short-term-guests')
    revalidatePath('/housekeeping')
    return { id: res.id, guestIds: res.guests.map((g) => g.id) }
  })
}

export async function updateShortTermStayDatesAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await updateShortTermStayDates(db, ctx, input)
    revalidatePath('/short-term-guests')
    revalidatePath(`/short-term-guests/${res.id}`)
    revalidatePath('/housekeeping')
    return res
  })
}

export async function changeShortTermStayRoomAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await changeShortTermStayRoom(db, ctx, input)
    revalidatePath('/short-term-guests')
    revalidatePath(`/short-term-guests/${res.id}`)
    revalidatePath('/housekeeping')
    return res
  })
}

export async function checkoutShortTermStayAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await checkoutShortTermStay(db, ctx, input)
    revalidatePath('/short-term-guests')
    revalidatePath(`/short-term-guests/${res.id}`)
    revalidatePath('/housekeeping')
    return res
  })
}

export async function cancelShortTermStayAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await cancelShortTermStay(db, ctx, input)
    revalidatePath('/short-term-guests')
    revalidatePath(`/short-term-guests/${res.id}`)
    revalidatePath('/housekeeping')
    return res
  })
}

export async function updateShortTermStayContactAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await updateShortTermStayContact(db, ctx, input)
    revalidatePath(`/short-term-guests/${res.id}`)
    revalidatePath('/housekeeping')
    return res
  })
}

export async function upsertShortTermGuestAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await upsertShortTermGuest(db, ctx, input)
    revalidatePath('/short-term-guests')
    revalidatePath(`/short-term-guests/${res.stayId}`)
    revalidatePath('/housekeeping')
    return res
  })
}

export async function removeShortTermGuestAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await removeShortTermGuest(db, ctx, input)
    revalidatePath('/short-term-guests')
    revalidatePath('/housekeeping')
  })
}

export async function deleteShortTermStayAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteShortTermStay(db, ctx, input)
    revalidatePath('/short-term-guests')
    revalidatePath('/housekeeping')
  })
}
