'use client'

import { DetailDeleteButton, DetailEditButton } from '@/components/row-actions'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { ContactChip, type ContactOption } from '@/modules/contacts/ui'
import { deleteJobAction, deleteLogAction, getJobDetailAction, setJobActiveAction } from '../server/jobs/actions'
import type { JobItem, JobLogItem } from '../server/jobs/service'
import { DueChip } from './due-chip'
import { JobFormDialog } from './job-form'
import { placeText, ruleText } from './job-row'
import { LogDoneDialog } from './log-done-dialog'
import { PhotoViewer } from './photo-viewer'

type Detail = { job: JobItem; logs: JobLogItem[] }

/** Popup chi tiết việc: quy tắc, hạn kế tiếp và lịch sử các lần làm (người làm, giá, ảnh). */
export function JobDetailDialog({
  jobId,
  facilities,
  rooms,
  assetOptions = [],
  staff,
  contactOptions,
  userId,
  canDelete,
  canEdit = true,
  open,
  onOpenChange,
  highlightLogId,
}: {
  /** Lần làm được mở từ phiếu chi: làm nổi và cuộn tới. */
  highlightLogId?: string
  jobId: string
  facilities: { id: string; name: string }[]
  rooms: { id: string; code: string; facilityId: string }[]
  assetOptions?: { id: string; code: string; name: string; facilityId: string }[]
  staff: { id: string; name: string }[]
  contactOptions: ContactOption[] | null
  userId: string
  canDelete: boolean
  canEdit?: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [detail, setDetail] = useState<Detail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [logging, setLogging] = useState(false)
  const [viewing, setViewing] = useState<{ photos: { id: string; name: string }[]; start: number } | null>(null)
  const [deletingLog, setDeletingLog] = useState<string | null>(null)
  const [deletingJob, setDeletingJob] = useState(false)
  const [, start] = useTransition()

  const [tick, setTick] = useState(0)
  const load = () => setTick((t) => t + 1)
  useEffect(() => {
    let alive = true
    void getJobDetailAction(jobId).then((r) => {
      if (!alive) return
      if (r.ok) setDetail(r.data as Detail)
      else setError(r.error)
    })
    return () => {
      alive = false
    }
  }, [jobId, tick])

  if (!detail)
    return (
      <FormDialog title="Việc định kỳ" open={open} onOpenChange={onOpenChange} size="md">
        <p className="text-sm text-muted-foreground">{error ?? 'Đang tải…'}</p>
      </FormDialog>
    )
  const { job, logs } = detail
  const facilityName = facilities.find((f) => f.id === job.facilityId)?.name ?? ''

  return (
    <>
      <FormDialog
        title={job.name}
        description={[placeText(job), facilityName, job.assetLabel].filter(Boolean).join(' · ')}
        open={open}
        onOpenChange={onOpenChange}
        size="md"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {job.isActive ? (
              <DueChip nextDueOn={job.nextDueOn} status={job.status} />
            ) : (
              <span className="text-xs">Đã tắt</span>
            )}
            <span className="text-sm text-muted-foreground">{ruleText(job)}</span>
            {canEdit && job.isActive && (
              <Button className="ml-auto" onClick={() => setLogging(true)}>
                Ghi đã làm
              </Button>
            )}
          </div>
          {job.contacts.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-medium">Người liên hệ</span>
              {job.contacts.map((c) => (
                <ContactChip key={c.id} contact={c} />
              ))}
            </div>
          )}
          {job.jobRooms.length > 0 && (
            <p className="text-sm tabular-nums">Áp dụng cho phòng: {job.jobRooms.map((r) => r.code).join(', ')}</p>
          )}
          {job.note && <p className="text-sm text-muted-foreground">{job.note}</p>}
          <div className="space-y-2">
            <p className="text-[13px] font-medium">Lịch sử các lần làm</p>
            {logs.length === 0 ? (
              <p className="text-sm text-muted-foreground">Chưa làm lần nào. Bấm Ghi đã làm sau khi xong việc.</p>
            ) : (
              <ul className="divide-y divide-border/60 rounded-xl border border-border/70">
                {logs.map((l) => (
                  <li
                    key={l.id}
                    ref={l.id === highlightLogId ? (el) => el?.scrollIntoView({ block: 'center' }) : undefined}
                    className={`space-y-1 px-3 py-2 text-sm ${l.id === highlightLogId ? 'bg-primary/10' : ''}`}
                  >
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="tabular-nums">{formatDateVN(l.doneOn)}</span>
                      {l.doneByName && <span>{l.doneByName}</span>}
                      {l.contacts.map((c) => (
                        <ContactChip key={c.id} contact={c} />
                      ))}
                      {l.cost != null && <span className="ml-auto tabular-nums">{formatVND(l.cost)}</span>}
                      {(canEdit || canDelete) && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className={l.cost == null ? 'ml-auto' : ''}
                          onClick={() => setDeletingLog(l.id)}
                        >
                          Xoá
                        </Button>
                      )}
                    </div>
                    {l.roomCodes.length > 0 && (
                      <p className="text-[13px] tabular-nums">Phòng đã làm: {l.roomCodes.join(', ')}</p>
                    )}
                    {l.note && <p className="text-[13px] text-muted-foreground">{l.note}</p>}
                    {l.photos.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {l.photos.map((p, i) => (
                          <button
                            key={p.id}
                            type="button"
                            aria-label={`Xem ảnh ${i + 1}`}
                            onClick={() => setViewing({ photos: l.photos, start: i })}
                            className="focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={`/api/files/${p.id}?thumb=1`}
                              alt={p.name || `Ảnh ${i + 1}`}
                              className="size-12 rounded-md border border-border/70 object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex flex-wrap justify-end gap-2 border-t border-border/70 pt-3">
            {canEdit && <DetailEditButton onClick={() => setEditing(true)} />}
            {canDelete && <DetailDeleteButton onClick={() => setDeletingJob(true)} />}
            {canEdit && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  start(async () => {
                    const r = await setJobActiveAction(job.id, !job.isActive)
                    if (!r.ok) return void toast.error(r.error)
                    toast.success(job.isActive ? 'Đã tắt việc' : 'Đã bật lại')
                    load()
                    router.refresh()
                  })
                }
              >
                {job.isActive ? 'Tắt việc' : 'Bật lại'}
              </Button>
            )}
          </div>
        </div>
      </FormDialog>
      {editing && (
        <JobFormDialog
          job={{ ...job, contactIds: job.contacts.map((c) => c.id) }}
          contactOptions={contactOptions}
          facilities={facilities}
          rooms={rooms}
          assetOptions={assetOptions}
          open
          onOpenChange={(o) => {
            setEditing(o)
            if (!o) load()
          }}
        />
      )}
      {logging && (
        <LogDoneDialog
          job={job}
          staff={staff}
          contactOptions={contactOptions}
          facilities={facilities}
          userId={userId}
          open
          onOpenChange={setLogging}
          onDone={() => load()}
        />
      )}
      {viewing && (
        <PhotoViewer photos={viewing.photos} start={viewing.start} open onOpenChange={(o) => !o && setViewing(null)} />
      )}
      <ConfirmDialog
        open={!!deletingLog}
        onOpenChange={(o) => !o && setDeletingLog(null)}
        title="Xoá lần ghi này?"
        description="Hạn kế tiếp được tính lại."
        confirmLabel="Xoá"
        destructive
        onConfirm={() =>
          start(async () => {
            const r = await deleteLogAction(deletingLog ?? '')
            if (!r.ok) return void toast.error(r.error)
            toast.success('Đã xoá')
            setDeletingLog(null)
            load()
            router.refresh()
          })
        }
      />
      <ConfirmDialog
        open={deletingJob}
        onOpenChange={setDeletingJob}
        title={`Xoá ${job.name}?`}
        description="Xoá luôn lịch sử và ảnh của việc này. Không hoàn tác được."
        confirmLabel="Xoá"
        destructive
        onConfirm={() =>
          start(async () => {
            const r = await deleteJobAction(job.id)
            if (!r.ok) return void toast.error(r.error)
            toast.success('Đã xoá việc')
            setDeletingJob(false)
            onOpenChange(false)
            router.refresh()
          })
        }
      />
    </>
  )
}
