'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { PickerDialog, type PickerItem } from '@/components/picker-dialog'
import { Button } from '@/components/ui/button'
import { setIncidentLinksAction } from '../../server/incidents/actions'
import { IncidentPeek } from './incident-peek'

export type LinkCandidate = { id: string; title: string; place: string; status: string }

/** Sự cố cũ gắn vào để tham khảo, kèm nút sửa danh sách bằng hộp tìm lọc. */
export function IncidentLinks({
  incidentId,
  linkedIds,
  candidates,
  readOnly = false,
}: {
  incidentId: string
  linkedIds: string[]
  candidates: LinkCandidate[]
  readOnly?: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const items: PickerItem[] = candidates.map((c) => ({ id: c.id, title: c.title, sub: c.place, tag: c.status }))
  const linked = linkedIds.map((id) => candidates.find((c) => c.id === id)).filter((c): c is LinkCandidate => !!c)

  return (
    <section aria-label="Sự cố cũ để tham khảo" className="space-y-2 rounded-lg border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Sự cố cũ để tham khảo</h2>
        {!readOnly && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending}
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            {linked.length ? 'Sửa danh sách' : 'Gắn sự cố cũ'}
          </Button>
        )}
      </div>
      {linked.length === 0 ? (
        <p className="text-sm text-muted-foreground">Chưa gắn sự cố cũ nào.</p>
      ) : (
        <ul className="divide-y divide-border/60">
          {linked.map((c) => (
            <li key={c.id} className="py-2">
              <IncidentPeek id={c.id} title={c.title} className="text-left text-sm font-medium underline" />
              <p className="text-xs text-muted-foreground">
                {c.place} · {c.status}
              </p>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <PickerDialog
          open
          multiple
          onOpenChange={(o) => !o && setOpen(false)}
          title="Gắn sự cố cũ"
          items={items}
          selected={linkedIds}
          searchPlaceholder="Tìm theo tiêu đề sự cố"
          tagPlaceholder="Mọi trạng thái"
          confirmLabel="Lưu danh sách"
          emptyText="Chưa có sự cố nào để gắn."
          onConfirm={(ids) =>
            start(async () => {
              const r = await setIncidentLinksAction(incidentId, ids.slice(0, 10))
              if (!r.ok) toast.error(r.error)
              else {
                toast.success('Đã lưu sự cố cũ gắn kèm')
                router.refresh()
              }
            })
          }
        />
      )}
    </section>
  )
}
