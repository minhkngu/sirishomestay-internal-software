'use client'

import { useTableFilter } from '@/components/list/table-filter'
import { DetailDeleteButton, DetailEditButton } from '@/components/row-actions'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AttachmentPhotos } from '@/modules/platform/ui'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormDialog } from '@/components/form-dialog'
import { useInRouteModal } from '@/components/route-modal-context'
import { Msg, useRun } from '@/components/use-run'
import { formatDateVN } from '@/domain/dates'
import { deleteShortTermStayAction } from '../../actions'
import { CONTACT_CHANNEL_LABELS, GUEST_ID_TYPE_LABELS, HOUSEKEEPING_STATUS_LABELS } from '../../domain/constants'
import { DOC_KIND_LABELS, type StayDetailData } from './stay-detail-types'
import { StayEditForm } from './stay-edit-form'

export function StayDetail({
  detail,
  facilityRooms: _facilityRooms,
  canDelete,
}: {
  detail: StayDetailData
  facilityRooms?: { id: string; code: string }[]
  /** Có quyền Xoá Khách ngắn hạn ở cơ sở của lượt này không. */
  canDelete: boolean
}) {
  void _facilityRooms
  const router = useRouter()
  const inModal = useInRouteModal()
  const { pending, error, ok, run } = useRun()
  const { stay, guests, tasks } = detail
  const guest = guests[0]
  const { filtered: visibleTasks, controls: taskControls } = useTableFilter(tasks, [
    { id: 'date', label: 'Ngày dọn', type: 'date', value: (row) => row.scheduledDate },
    { id: 'room', label: 'Phòng', value: (row) => row.roomCode },
    { id: 'status', label: 'Trạng thái', value: (row) => HOUSEKEEPING_STATUS_LABELS[row.status] },
    { id: 'employee', label: 'Nhân viên', value: (row) => row.assignedName },
    { id: 'note', label: 'Ghi chú', value: (row) => row.note },
  ])

  const [editOpen, setEditOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const info: [string, string][] = guest
    ? [
        ['Quốc tịch', guest.nationality || '—'],
        ['Số điện thoại', guest.phone || '—'],
        ['Email', guest.email || '—'],
        [GUEST_ID_TYPE_LABELS[guest.idType], guest.idNumber || '—'],
        ['Visa', guest.isVisaFree ? 'Miễn thị thực' : guest.visaExpiry ? `HSD ${formatDateVN(guest.visaExpiry)}` : '—'],
      ]
    : []
  const contactInfo: [string, string][] = [
    ['Kênh nhắn tin', CONTACT_CHANNEL_LABELS[stay.contactChannel] ?? stay.contactChannel],
    ['SĐT / ID liên hệ', stay.contactHandle || '—'],
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {!inModal && (
            <div className="text-xs text-muted-foreground">
              <Link href="/short-term-guests" className="hover:underline">
                Khách ngắn hạn
              </Link>{' '}
              / Hồ sơ khách
            </div>
          )}
          <h1 className="mt-1 text-xl font-semibold">{guest?.fullName ?? 'Hồ sơ khách ngắn hạn'}</h1>
        </div>

        <div className="flex items-center gap-2">
          <DetailEditButton disabled={pending} onClick={() => setEditOpen(true)} />
          {canDelete && <DetailDeleteButton disabled={pending} onClick={() => setConfirmDelete(true)} />}
        </div>
      </div>

      <Msg error={error} ok={ok} />

      <div className="space-y-4 rounded-2xl border border-border/70 bg-card p-4">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {[...info, ...contactInfo].map(([k, v]) => (
            <div key={k} className="flex gap-2">
              <dt className="w-32 shrink-0 text-muted-foreground">{k}</dt>
              <dd className="font-medium break-words">{v}</dd>
            </div>
          ))}
          <div className="flex gap-2 sm:col-span-2">
            <dt className="w-32 shrink-0 text-muted-foreground">Ghi chú</dt>
            <dd className="font-medium break-words whitespace-pre-wrap">{stay.note || '—'}</dd>
          </div>
        </dl>

        {guest && guest.files.length > 0 && (
          <div className="space-y-2 border-t border-border/60 pt-3">
            <div className="text-xs font-medium text-muted-foreground">Giấy tờ đính kèm</div>
            <AttachmentPhotos
              readOnly={!canDelete}
              photos={guest.files.map((f) => {
                const kind = (f.meta as { docKind?: string } | null)?.docKind
                return { id: f.id, name: DOC_KIND_LABELS[kind ?? ''] ?? f.name }
              })}
            />
          </div>
        )}
      </div>

      {tasks.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Lịch sử dọn phòng ({visibleTasks.length})</h2>
            <Link href="/housekeeping" className="text-sm text-primary hover:underline">
              Mở Lịch dọn phòng
            </Link>
          </div>
          {taskControls}
          <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
            <table className="w-full text-sm">
              <thead className="border-b border-border/70 bg-muted/30 text-left text-[13px] text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Ngày dọn</th>
                  <th className="px-4 py-2.5 font-medium">Phòng</th>
                  <th className="px-4 py-2.5 font-medium">Trạng thái</th>
                  <th className="px-4 py-2.5 font-medium">Nhân viên</th>
                  <th className="px-4 py-2.5 font-medium">Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {visibleTasks.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-2.5 tabular-nums">{formatDateVN(t.scheduledDate)}</td>
                    <td className="px-4 py-2.5">Phòng {t.roomCode}</td>
                    <td className="px-4 py-2.5">{HOUSEKEEPING_STATUS_LABELS[t.status]}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{t.assignedName ?? '—'}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{t.note || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Xoá hồ sơ khách ngắn hạn này?"
        description="Hồ sơ khách và các lịch dọn phòng chưa làm của lượt ở này bị xoá. Không hoàn tác được."
        confirmLabel="Xoá"
        destructive
        onConfirm={() =>
          run(async () => {
            const res = await deleteShortTermStayAction({ stayId: stay.id })
            if (res.ok) {
              setConfirmDelete(false)
              if (inModal) {
                router.back()
                router.refresh()
              } else router.push('/short-term-guests')
            }
            return res
          })
        }
      />
      {editOpen && (
        <FormDialog open onOpenChange={setEditOpen} title="Sửa hồ sơ khách" size="md">
          <StayEditForm detail={detail} onDone={() => setEditOpen(false)} onCancel={() => setEditOpen(false)} />
        </FormDialog>
      )}
    </div>
  )
}
