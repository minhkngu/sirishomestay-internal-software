'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatVND } from '@/domain/money'
import type { ContactOption } from '@/modules/contacts/ui'
import { deleteJobAction } from '../server/jobs/actions'
import type { JobItem } from '../server/jobs/service'
import { JobDetailDialog } from './job-detail'
import { JobFormDialog } from './job-form'
import { JobRow } from './job-row'
import { LogDoneDialog } from './log-done-dialog'

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim()
type Tab = 'due' | 'all' | 'off'

export function JobList({
  jobs,
  facilities,
  rooms,
  assetOptions = [],
  staff,
  contactOptions,
  userId,
  canDelete,
  canEdit = true,
  initialOpenId,
  highlightLogId,
  doneThisMonth,
  costThisMonth,
}: {
  jobs: JobItem[]
  facilities: { id: string; name: string }[]
  rooms: { id: string; code: string; facilityId: string }[]
  assetOptions?: { id: string; code: string; name: string; facilityId: string }[]
  staff: { id: string; name: string }[]
  contactOptions: ContactOption[] | null
  userId: string
  canDelete: boolean
  canEdit?: boolean
  initialOpenId?: string
  highlightLogId?: string
  doneThisMonth: number
  costThisMonth: number
}) {
  const [tab, setTab] = useState<Tab>('due')
  const [q, setQ] = useState('')
  const [facilityId, setFacilityId] = useState('')
  const [roomId, setRoomId] = useState('')
  const [adding, setAdding] = useState(false)
  const [openId, setOpenId] = useState<string | null>(initialOpenId ?? null)
  const [logging, setLogging] = useState<JobItem | null>(null)
  const router = useRouter()
  const [editing, setEditing] = useState<JobItem | null>(null)
  const [deleting, setDeleting] = useState<JobItem | null>(null)

  const facilityName = (id: string) => facilities.find((f) => f.id === id)?.name ?? ''
  const shown = useMemo(() => {
    const text = fold(q)
    return jobs.filter(
      (j) =>
        (tab === 'all' || (tab === 'due' ? j.isActive : !j.isActive)) &&
        (!facilityId || j.facilityId === facilityId) &&
        (!roomId || j.roomId === roomId || j.roomIds.includes(roomId)) &&
        (!text || fold(j.name).includes(text)),
    )
  }, [jobs, tab, q, facilityId, roomId])

  const active = jobs.filter((j) => j.isActive)
  const overdue = active.filter((j) => j.status === 'overdue').length
  const soon = active.filter((j) => j.status === 'soon').length
  const groups: [string, JobItem[]][] = [
    ['Quá hạn', shown.filter((j) => j.isActive && j.status === 'overdue')],
    ['Trong 7 ngày', shown.filter((j) => j.isActive && j.status === 'soon')],
    ['Chưa tới', shown.filter((j) => j.isActive && j.status === 'ok')],
    ['Đã tắt', shown.filter((j) => !j.isActive)],
  ]

  return (
    <div className="space-y-4">
      <div
        data-stats
        className="grid grid-cols-2 divide-x divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card lg:grid-cols-4 lg:divide-y-0"
      >
        {(
          [
            ['Quá hạn', String(overdue), overdue > 0 ? 'text-red-700' : ''],
            ['Đến hạn trong 7 ngày', String(soon), ''],
            ['Đã làm trong tháng', String(doneThisMonth), ''],
            ['Tổng chi trong tháng', formatVND(costThisMonth), ''],
          ] as const
        ).map(([label, n, tone]) => (
          <div key={label} className="px-4 py-3">
            <div className="text-[13px] text-muted-foreground">{label}</div>
            <div className={`text-2xl font-semibold tabular-nums ${tone}`}>{n}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <TabsList>
            <TabsTrigger value="due">Cần làm</TabsTrigger>
            <TabsTrigger value="all">Tất cả</TabsTrigger>
            <TabsTrigger value="off">Đã tắt</TabsTrigger>
          </TabsList>
        </Tabs>
        {canEdit && (
          <Button data-fab className="ml-auto" onClick={() => setAdding(true)}>
            Thêm việc định kỳ
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Tìm việc"
          placeholder="Tìm theo tên việc"
          className="h-9 min-w-0 flex-1 basis-56"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div data-filters className="contents">
          <OptionSelect
            ariaLabel="Toà"
            className="w-full sm:w-44"
            value={facilityId}
            onValueChange={(v) => {
              setFacilityId(v)
              setRoomId('')
            }}
            options={[{ value: '', label: 'Mọi toà' }, ...facilities.map((f) => ({ value: f.id, label: f.name }))]}
          />
          <OptionSelect
            ariaLabel="Vị trí"
            className="w-full sm:w-44"
            value={roomId}
            onValueChange={setRoomId}
            disabled={!facilityId}
            options={[
              { value: '', label: facilityId ? 'Mọi vị trí' : 'Chọn toà trước' },
              ...rooms
                .filter((r) => r.facilityId === facilityId)
                .map((r) => ({ value: r.id, label: `Phòng ${r.code}` })),
            ]}
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
        {shown.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            {jobs.length === 0
              ? 'Chưa có việc định kỳ nào. Thêm việc đầu tiên để được nhắc khi đến hạn.'
              : 'Không có việc nào khớp bộ lọc.'}
          </p>
        ) : (
          groups
            .filter(([, list]) => list.length > 0)
            .map(([title, list]) => (
              <section key={title}>
                <h2 className="border-b border-border/70 bg-muted/30 px-4 py-1.5 text-[13px] text-muted-foreground">
                  {title} <span className="tabular-nums">({list.length})</span>
                </h2>
                <ul className="divide-y divide-border/60 border-b border-border/70 last:border-b-0">
                  {list.map((j) => (
                    <JobRow
                      key={j.id}
                      job={j}
                      facilityName={facilityName(j.facilityId)}
                      onOpen={() => setOpenId(j.id)}
                      onLog={canEdit ? () => setLogging(j) : undefined}
                      onEdit={canEdit ? () => setEditing(j) : undefined}
                      onDelete={canDelete ? () => setDeleting(j) : undefined}
                    />
                  ))}
                </ul>
              </section>
            ))
        )}
      </div>

      {editing && (
        <JobFormDialog
          job={{ ...editing, contactIds: editing.contacts.map((c) => c.id) }}
          facilities={facilities}
          rooms={rooms}
          assetOptions={assetOptions}
          contactOptions={contactOptions}
          open
          onOpenChange={(o) => !o && setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Xoá ${deleting?.name ?? ''}?`}
        description="Xoá luôn lịch sử và ảnh của việc này. Không hoàn tác được."
        confirmLabel="Xoá"
        destructive
        onConfirm={async () => {
          if (!deleting) return
          const r = await deleteJobAction(deleting.id)
          if (!r.ok) return void toast.error(r.error)
          toast.success('Đã xoá việc')
          setDeleting(null)
          router.refresh()
        }}
      />
      {adding && (
        <JobFormDialog
          facilities={facilities}
          rooms={rooms}
          assetOptions={assetOptions}
          contactOptions={contactOptions}
          open
          onOpenChange={setAdding}
        />
      )}
      {openId && (
        <JobDetailDialog
          jobId={openId}
          highlightLogId={highlightLogId}
          facilities={facilities}
          rooms={rooms}
          assetOptions={assetOptions}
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
    </div>
  )
}
