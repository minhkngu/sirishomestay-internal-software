'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { formatFinanceCashMessage } from '@/lib/telegram/notifications'
import { runAfterSafe } from '@/lib/telegram/run-after'
import { dispatchTelegramEvent, getAccessContext } from '@/modules/platform'
import { addFinanceCashEntry, deleteFinanceCashEntry, getFinanceCashBalance } from './service'

const refresh = () => revalidatePath('/finance-cash')

/** Báo vào nhóm Telegram sau khi nạp, rút hoặc xoá dòng; lỗi gửi tin không làm hỏng thao tác. */
function notify(
  ctx: Awaited<ReturnType<typeof getAccessContext>>,
  action: 'added' | 'deleted',
  row: { kind: string; amount: number; occurredOn: string; note: string },
) {
  if (row.kind !== 'topup' && row.kind !== 'withdraw') return
  const kind = row.kind
  runAfterSafe(async () => {
    const msg = formatFinanceCashMessage({
      action,
      kind,
      amount: row.amount,
      occurredOn: row.occurredOn,
      balance: await getFinanceCashBalance(db, ctx),
      actorName: ctx.fullName || ctx.email,
      note: row.note,
    })
    await dispatchTelegramEvent(db, {
      eventType: 'finance_cash',
      facilityId: null,
      text: msg.text,
      variables: msg.variables,
    })
  })
}

export async function addFinanceCashEntryAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const row = await addFinanceCashEntry(db, ctx, input)
    refresh()
    notify(ctx, 'added', row)
    return { id: row.id }
  })
}

export async function deleteFinanceCashEntryAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const row = await deleteFinanceCashEntry(db, ctx, id)
    refresh()
    notify(ctx, 'deleted', row)
  })
}
