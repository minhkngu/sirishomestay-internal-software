'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext, getStorage } from '@/modules/platform'
import { recordingContractBlocks } from '@/modules/tenants'
import {
  createAssignment,
  createExtension,
  createOccupantChange,
  createTermination,
  createTransfer,
  exportAddendum,
  setAddendumSignStatus,
  type AddendumKind,
} from './service'
import { previewAddendum } from './queries'
import { cancelRoomChange, createRoomChange, roomChangeBlockers, roomChangeMeters } from './room-change'

const refresh = () => {
  revalidatePath('/contracts', 'layout')
  revalidatePath('/invoices', 'layout')
  revalidatePath('/rooms', 'layout')
}
const summary = (r: Awaited<ReturnType<typeof createExtension>>) => ({
  id: r.addendum.id,
  adjustments: r.adjustments,
  depositEntry: r.depositEntry,
  invoice: r.invoice,
  handoverItems: r.handoverItems ?? [],
})
export async function previewAddendumAction(kind: AddendumKind, leaseId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => summary(await previewAddendum(db, ctx, kind, leaseId, input)))
}
export async function createOccupantChangeAction(leaseId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = summary(await createOccupantChange(db, ctx, leaseId, input))
    refresh()
    return r
  })
}
export async function createExtensionAction(leaseId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = summary(await createExtension(db, ctx, leaseId, input))
    refresh()
    return r
  })
}
export async function createTransferAction(leaseId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = summary(await createTransfer(db, ctx, leaseId, input))
    refresh()
    return r
  })
}
export async function createAssignmentAction(leaseId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = summary(await recordingContractBlocks(db, ctx, () => createAssignment(db, ctx, leaseId, input)))
    refresh()
    return r
  })
}
export async function createRoomChangeAction(leaseId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await recordingContractBlocks(db, ctx, () => createRoomChange(db, ctx, leaseId, input))
    refresh()
    return r
  })
}
export async function roomChangeBlockerAction(leaseId: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => roomChangeBlockers(db, ctx, leaseId))
}
export async function roomChangeMetersAction(leaseId: string, newRoomId: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => roomChangeMeters(db, ctx, leaseId, newRoomId))
}
export async function cancelRoomChangeAction(oldLeaseId: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await cancelRoomChange(db, ctx, oldLeaseId, getStorage())
    refresh()
    return { pendingFiles: 0 }
  })
}
export async function createTerminationAction(leaseId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = summary(await createTermination(db, ctx, leaseId, input))
    refresh()
    return r
  })
}
export async function setAddendumSignStatusAction(
  id: string,
  status: 'draft' | 'exported' | 'signed',
  signedFileId?: string,
) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await setAddendumSignStatus(db, ctx, id, status, signedFileId)
    refresh()
    return {}
  })
}
export async function exportAddendumAction(id: string, templateId?: string, preview = false) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await exportAddendum(db, ctx, getStorage(), id, templateId, preview)
    refresh()
    return r
  })
}
