'use client'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { useTableFilter } from '@/components/list/table-filter'
import { RowActions, RowDeleteButton, RowPrimaryButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { FileUpload } from '@/modules/platform/ui'
import { formatDateVN } from '@/domain/dates'
import { exportAddendumAction, setAddendumSignStatusAction } from '../../server/addenda/actions'
import { previewContractRestoreAction, restoreContractAction } from '../../server/contracts/actions'
import { SignChip } from '@/components/contract-ui'

const TYPE: Record<string, string> = {
  extension: 'Gia hạn',
  transfer: 'Chuyển phòng',
  assignment: 'Chuyển nhượng',
  termination: 'Thanh lý',
  occupants: 'Đổi người ở',
}

export function AddendaList({
  items,
  leaseId,
  canRemove = false,
}: {
  /** Hợp đồng chứa các phụ lục; có cùng `canRemove` thì mỗi dòng có nút Xoá (gỡ phụ lục mới nhất). */
  leaseId?: string
  canRemove?: boolean
  items: {
    id: string
    type: string
    effectiveDate: string
    signStatus: string
    signedFileId?: string | null
    /** Trước/Sau của phụ lục gia hạn (chỉ để tham khảo). */
    changes?: { label: string; before: string; after: string }[]
  }[]
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [preview, setPreview] = useState<{ url: string; title: string } | null>(null)
  type Removal = {
    addendumId: string
    token: string
    items: { type: string; id: string; label: string }[]
    blocked: string | null
  }
  const [removal, setRemoval] = useState<Removal | null>(null)

  const { filtered, controls } = useTableFilter(items, [
    { id: 'type', label: 'Loại', value: (row) => TYPE[row.type] ?? row.type },
    { id: 'date', label: 'Ngày hiệu lực', type: 'date', value: (row) => row.effectiveDate },
    { id: 'status', label: 'Trạng thái ký', value: (row) => row.signStatus },
  ])

  /** Gỡ phụ lục = khôi phục hợp đồng về trước lần thay đổi gần nhất; chỉ gỡ được phụ lục mới nhất. */
  function askRemove(addendumId: string) {
    if (!leaseId) return
    start(async () => {
      const r = await previewContractRestoreAction('lease', leaseId)
      if (!r.ok) return void toast.error(r.error)
      if (!r.data.items.some((i) => i.type === 'addendum' && i.id === addendumId))
        return void toast.error('Chỉ gỡ được phụ lục mới nhất. Hãy gỡ các thay đổi sau phụ lục này trước.')
      setRemoval({ addendumId, token: r.data.token, items: r.data.items, blocked: r.data.blockedReason })
    })
  }
  if (!items.length) return <p className="py-3 text-sm text-muted-foreground">Chưa có phụ lục nào.</p>
  return (
    <>
      <div className="mb-3">{controls}</div>
      <ul className="divide-y divide-border/60">
        {filtered.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-foreground">{TYPE[a.type] ?? a.type}</span>
                <SignChip status={a.signStatus} />
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">Hiệu lực {formatDateVN(a.effectiveDate)}</p>
              {a.changes && a.changes.length > 0 && (
                <table className="mt-2 w-full max-w-md text-xs">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="pr-3 font-normal">Khoản</th>
                      <th className="pr-3 font-normal">Trước</th>
                      <th className="font-normal">Sau</th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.changes.map((c) => (
                      <tr key={c.label}>
                        <td className="pr-3 py-0.5">{c.label}</td>
                        <td className="pr-3 py-0.5">{c.before}</td>
                        <td className="py-0.5 font-medium">{c.after}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <RowActions className="flex-wrap">
              {a.type !== 'occupants' && (
                <RowPrimaryButton
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await exportAddendumAction(a.id, undefined, true)
                      if (!r.ok) toast.error(r.error)
                      else
                        setPreview({
                          url: `/api/files/${r.data.fileId}?inline=1`,
                          title: `Phụ lục ${TYPE[a.type] ?? a.type} · ${formatDateVN(a.effectiveDate)}`,
                        })
                    })
                  }
                >
                  Xem trước
                </RowPrimaryButton>
              )}
              {a.type !== 'occupants' && (
                <RowPrimaryButton
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await exportAddendumAction(a.id)
                      if (!r.ok) toast.error(r.error)
                      else {
                        window.location.assign(new URL(`/api/files/${r.data.fileId}`, window.location.origin))
                        router.refresh()
                      }
                    })
                  }
                >
                  Xuất Word
                </RowPrimaryButton>
              )}
              {a.signedFileId && (
                <RowPrimaryButton
                  onClick={() =>
                    window.location.assign(new URL(`/api/files/${a.signedFileId}`, window.location.origin))
                  }
                >
                  Xem bản đã ký
                </RowPrimaryButton>
              )}
              {a.signStatus !== 'signed' && a.type === 'assignment' && (
                <FileUpload
                  size="sm"
                  variant="outline"
                  ownerType="signed_addendum"
                  ownerId={a.id}
                  accept="application/pdf,image/*"
                  label="Tải phụ lục đã ký"
                  onUploaded={(fileId) =>
                    start(async () => {
                      const r = await setAddendumSignStatusAction(a.id, 'signed', fileId)
                      if (!r.ok) toast.error(r.error)
                      else router.refresh()
                    })
                  }
                />
              )}
              {a.signStatus !== 'signed' && a.type !== 'assignment' && (
                <RowPrimaryButton
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await setAddendumSignStatusAction(a.id, 'signed')
                      if (!r.ok) toast.error(r.error)
                      else router.refresh()
                    })
                  }
                >
                  Đánh dấu đã ký
                </RowPrimaryButton>
              )}
              {canRemove && leaseId && (
                <RowDeleteButton
                  label={`Gỡ phụ lục ${TYPE[a.type] ?? a.type}`}
                  disabled={pending}
                  onClick={() => askRemove(a.id)}
                />
              )}
            </RowActions>
          </li>
        ))}
      </ul>
      <Dialog open={!!removal} onOpenChange={(open) => !open && setRemoval(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogTitle>Gỡ phụ lục này?</DialogTitle>
          <p className="text-sm text-muted-foreground">
            Hợp đồng được khôi phục về trước lần thay đổi gần nhất. Các mục sau bị xoá hoặc đưa về trạng thái trước:
          </p>
          <ul className="max-h-56 list-disc space-y-1 overflow-y-auto pl-5 text-sm">
            {removal?.items.map((i) => (
              <li key={`${i.type}-${i.id}`}>{i.label}</li>
            ))}
          </ul>
          {removal?.blocked && (
            <p role="alert" className="text-sm text-destructive">
              {removal.blocked}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRemoval(null)}>
              Huỷ
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={pending || !!removal?.blocked}
              onClick={() =>
                start(async () => {
                  if (!removal || !leaseId) return
                  const r = await restoreContractAction('lease', leaseId, removal.token)
                  if (!r.ok) return void toast.error(r.error)
                  toast.success('Đã gỡ phụ lục')
                  setRemoval(null)
                  router.refresh()
                })
              }
            >
              Gỡ phụ lục
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={!!preview} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="w-[min(95vw,960px)] max-w-none sm:max-w-none rounded-2xl">
          <DialogTitle>{preview?.title}</DialogTitle>
          {preview && (
            <iframe
              title={preview.title}
              src={preview.url}
              className="h-[70vh] w-full rounded-xl border border-border/80"
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
