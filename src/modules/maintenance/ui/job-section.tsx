'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { ContactOption } from '@/modules/contacts/ui'
import type { JobItem } from '../server/jobs/service'
import { JobDetailDialog } from './job-detail'
import { JobFormDialog } from './job-form'
import { JobRow } from './job-row'
import { LogDoneDialog } from './log-done-dialog'

/** Mục "Bảo trì định kỳ" trên trang toà hoặc phòng: danh sách dòng gọn, ghi đã làm ngay tại chỗ. */
export function JobSection({
  jobs,
  facilities,
  rooms,
  staff,
  contactOptions,
  userId,
  canDelete,
  canEdit = true,
  facilityId,
  roomId,
}: {
  jobs: JobItem[]
  facilities: { id: string; name: string }[]
  rooms: { id: string; code: string; facilityId: string }[]
  staff: { id: string; name: string }[]
  contactOptions: ContactOption[] | null
  userId: string
  canDelete: boolean
  canEdit?: boolean
  facilityId: string
  roomId?: string
}) {
  const [adding, setAdding] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [logging, setLogging] = useState<JobItem | null>(null)
  const facilityName = (id: string) => facilities.find((f) => f.id === id)?.name ?? ''
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold tracking-tight text-foreground">Bảo trì định kỳ ({jobs.length})</h2>
        {canEdit && (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
            Thêm việc
          </Button>
        )}
      </div>
      {jobs.length === 0 ? (
        <p className="text-sm text-muted-foreground">Chưa có việc định kỳ nào.</p>
      ) : (
        <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70 bg-card">
          {jobs.map((j) => (
            <JobRow
              key={j.id}
              job={j}
              facilityName={facilityName(j.facilityId)}
              onOpen={() => setOpenId(j.id)}
              onLog={canEdit ? () => setLogging(j) : undefined}
            />
          ))}
        </ul>
      )}
      {adding && (
        <JobFormDialog
          facilities={facilities}
          rooms={rooms}
          initialFacilityId={facilityId}
          initialRoomId={roomId}
          contactOptions={contactOptions}
          open
          onOpenChange={setAdding}
        />
      )}
      {openId && (
        <JobDetailDialog
          jobId={openId}
          facilities={facilities}
          rooms={rooms}
          staff={staff}
          contactOptions={contactOptions}
          userId={userId}
          canDelete={canDelete}
          canEdit={canEdit}
          open
          onOpenChange={(o) => !o && setOpenId(null)}
        />
      )}
      {logging && (
        <LogDoneDialog
          job={logging}
          staff={staff}
          contactOptions={contactOptions}
          facilities={facilities}
          userId={userId}
          open
          onOpenChange={(o) => !o && setLogging(null)}
        />
      )}
    </section>
  )
}
