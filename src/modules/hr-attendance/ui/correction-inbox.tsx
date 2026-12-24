'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { useInRouteModal } from '@/components/route-modal-context'
import { StatusChip } from '@/components/status-chip'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { ActionResult } from '@/lib/action-result'
import { CORRECTION_KIND_LABELS, CORRECTION_STATUS_LABELS } from '../domain/correction'
import { approveCorrectionAction, cancelCorrectionAction, rejectCorrectionAction } from '../server/corrections/actions'
import type { CorrectionItem } from '../server/corrections/service'
import { CorrectionSummary, STATUS_TONE } from './correction-requests'

/** Yêu cầu sửa chấm công đang chờ duyệt, đặt trên bảng công của quản lý. */
export function CorrectionInbox({ items, heading }: { items: CorrectionItem[]; heading?: string }) {
  const router = useRouter()
  const inModal = useInRouteModal()
  const [pending, start] = useTransition()
  const [rejecting, setRejecting] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const run = (action: () => Promise<ActionResult<unknown>>, done: string, leaveTo?: string) =>
    start(async () => {
      const result = await action()
      if (!result.ok) return void toast.error(result.error)
      toast.success(done)
      setRejecting(null)
      setReason('')
      // Yêu cầu đã rút thì không còn để xem, về trang Duyệt.
      // Trong popup thì đóng popup, giữ nguyên tab đang xem ở trang Duyệt.
      if (leaveTo && inModal) router.back()
      else if (leaveTo) router.replace(leaveTo)
      else router.refresh()
    })
  if (!items.length) return null
  return (
    <section className="space-y-3">
      {heading !== '' && (
        <h2 className="font-semibold">{heading ?? `Yêu cầu sửa chấm công chờ duyệt (${items.length})`}</h2>
      )}
      <div className={items.length > 1 ? 'grid gap-3 lg:grid-cols-2' : 'grid gap-3'}>
        {items.map((item) => (
          <article key={item.id} className="space-y-2 rounded-xl border bg-card p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-semibold">
                {item.employeeName} · {CORRECTION_KIND_LABELS[item.kind]}
              </p>
              <StatusChip tone={STATUS_TONE[item.status]}>{CORRECTION_STATUS_LABELS[item.status]}</StatusChip>
            </div>
            <CorrectionSummary item={item} />
            {item.decidedByName && (
              <p className="text-xs text-muted-foreground">
                {item.status === 'approved' ? 'Duyệt' : 'Xử lý'} bởi {item.decidedByName}
              </p>
            )}
            {item.canCancel && (
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => run(() => cancelCorrectionAction(item.id), 'Đã rút yêu cầu', '/approvals')}
                >
                  Rút yêu cầu
                </Button>
              </div>
            )}
            {item.canDecide && (
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => setRejecting(item.id)}>
                  Từ chối
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={pending}
                  onClick={() => run(() => approveCorrectionAction(item.id), 'Đã duyệt, bảng công đã cập nhật')}
                >
                  Duyệt
                </Button>
              </div>
            )}
          </article>
        ))}
      </div>
      <FormDialog
        title="Từ chối yêu cầu"
        size="sm"
        open={!!rejecting}
        onOpenChange={(open) => !open && setRejecting(null)}
      >
        <div className="space-y-3">
          <Textarea
            aria-label="Lý do từ chối"
            placeholder="Lý do từ chối"
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex justify-end">
            <Button
              type="button"
              variant="destructive"
              disabled={pending || !reason.trim()}
              onClick={() => run(() => rejectCorrectionAction({ id: rejecting, reason }), 'Đã từ chối')}
            >
              Từ chối
            </Button>
          </div>
        </div>
      </FormDialog>
    </section>
  )
}
