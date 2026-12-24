'use server'

import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { PAYMENT_METHOD_DISPLAY_LABELS } from '@/domain/payment-labels'
import { notifyAdvancePaid } from '@/modules/hr-payroll'
import { getAccessContext } from '@/modules/platform'
import { payApprovedAdvance } from './pay-advance'

const notifyOptions = z.object({ alsoNotify: z.boolean().default(false), note: z.string().max(1000).optional() })

export async function payApprovedAdvanceAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const { advance, employeeName } = await payApprovedAdvance(db, ctx, input)
    for (const path of [
      '/approvals',
      '/payments',
      '/hr/advances',
      '/my-advances',
      '/finance-cash',
      '/hr/payroll',
      '/my-payroll',
    ])
      revalidatePath(path)
    const options = notifyOptions.parse(input)
    if (!options.alsoNotify) return { sent: 0, notifyError: null }
    // Tiền đã ghi xong: lỗi gửi tin chỉ báo lại, không hoàn khoản chi.
    const sent = await toActionResult(() =>
      notifyAdvancePaid(db, ctx, {
        kind: 'paid',
        month: advance.paidOn.slice(0, 7),
        items: [
          {
            id: advance.id,
            date: advance.paidOn,
            fullName: employeeName || '—',
            amount: Number(advance.amount),
            methodLabel: PAYMENT_METHOD_DISPLAY_LABELS[advance.method] ?? advance.method,
          },
        ],
        note: options.note,
      }),
    )
    return sent.ok ? { sent: sent.data.sent, notifyError: null } : { sent: 0, notifyError: sent.error }
  })
}
