'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import type { IncidentStatus } from '@/domain/statuses'
import { setIncidentStatusAction } from '../../server/incidents/actions'

/** Nhãn nút chuyển sang bước tiếp theo. `busy` là lúc đang lưu. */
export function advanceLabel(status: string, busy = false): string {
  if (busy) return 'Đang lưu…'
  return status === 'new' ? 'Đang xử lý' : 'Hoàn tất'
}

/**
 * Chuyển trạng thái sự cố từ danh sách, bảng hoặc popup.
 * `busyId` là sự cố đang được lưu, để nút của đúng dòng đó báo đang làm.
 */
export function useAdvanceIncident(onDone: () => void) {
  const [pending, start] = useTransition()
  const [busyId, setBusyId] = useState<string | null>(null)

  function advance(id: string, to: Exclude<IncidentStatus, 'new'>) {
    setBusyId(id)
    start(async () => {
      try {
        const r = await setIncidentStatusAction(id, to)
        if (!r.ok) return void toast.error(r.error)
        onDone()
      } finally {
        setBusyId(null)
      }
    })
  }

  return { advance, pending, busyId }
}
