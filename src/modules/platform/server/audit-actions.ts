'use server'

import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { listEntityAuditLogs } from './audit'
import { getAccessContext } from './session'

export async function listRecordAuditHistoryAction(entityId: string, path?: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => listEntityAuditLogs(db, ctx, entityId, path))
}
