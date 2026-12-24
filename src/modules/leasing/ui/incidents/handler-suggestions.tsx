'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { HandlerSuggestion } from '../../domain/handler-suggestions'
import { suggestIncidentHandlersAction } from '../../server/incidents/actions'

/**
 * Gợi ý người nên xử lý dựa trên các sự cố đã xong có nội dung giống.
 * Chỉ gợi ý người có thể chọn ở form (nhân viên trong danh sách, liên hệ trong danh bạ) và chưa được chọn.
 * Nhân viên bấm vào thì thêm vào người thực hiện; thợ, nhà cung cấp thì thêm vào liên hệ.
 */
export function HandlerSuggestions({
  title,
  description,
  staffIds,
  contactIds,
  chosenStaffIds,
  chosenContactIds,
  onPickStaff,
  onPickContact,
}: {
  title: string
  description: string
  /** Nhân viên có thể chọn làm người thực hiện. */
  staffIds: string[]
  /** Liên hệ có thể gắn. */
  contactIds: string[]
  /** Nhân viên đã có tên (thực hiện hoặc theo dõi). */
  chosenStaffIds: string[]
  chosenContactIds: string[]
  onPickStaff: (id: string) => void
  onPickContact: (id: string) => void
}) {
  const [items, setItems] = useState<HandlerSuggestion[]>([])

  useEffect(() => {
    if (title.trim().length < 3) return
    let stale = false
    const t = setTimeout(async () => {
      const r = await suggestIncidentHandlersAction({ title, description })
      if (!stale) setItems(r.ok ? r.data : [])
    }, 500)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [title, description])

  const active = title.trim().length >= 3
  const shown = (active ? items : []).filter((s) =>
    s.kind === 'staff'
      ? staffIds.includes(s.id) && !chosenStaffIds.includes(s.id)
      : contactIds.includes(s.id) && !chosenContactIds.includes(s.id),
  )
  if (!shown.length) return null

  return (
    <div className="space-y-1.5 rounded-lg border border-primary/30 bg-primary/5 p-2.5">
      <p className="text-xs font-medium">Gợi ý người thực hiện (theo các sự cố giống đã xong)</p>
      <ul className="flex flex-wrap gap-1.5">
        {shown.map((s) => (
          <li key={`${s.kind}:${s.id}`}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-auto flex-col items-start gap-0 py-1 text-left"
              title={`Đã xử lý: ${s.examples.join('; ')}`}
              onClick={() => (s.kind === 'staff' ? onPickStaff(s.id) : onPickContact(s.id))}
            >
              <span className="text-sm">{s.name}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {s.kind === 'staff' ? 'Nhân viên' : 'Thợ, nhà cung cấp'} · {s.count} sự cố giống
              </span>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}
