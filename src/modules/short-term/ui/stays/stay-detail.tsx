'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ExternalLink, Plus, Trash2, X } from 'lucide-react'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Msg, useRun } from '@/components/use-run'
import { formatDateVN } from '@/domain/dates'
import { deleteFileAction } from '@/modules/platform/actions'
import { FileUpload } from '@/modules/platform/ui'
import {
  cancelShortTermStayAction,
  checkoutShortTermStayAction,
  removeShortTermGuestAction,
  updateShortTermStayContactAction,
  upsertShortTermGuestAction,
} from '../../actions'
import {
  CONTACT_CHANNEL_LABELS,
  CONTACT_CHANNELS,
  GUEST_ID_TYPE_LABELS,
  GUEST_ID_TYPES,
  HOUSEKEEPING_STATUS_LABELS,
  STAY_STATUS_LABELS,
  type ContactChannel,
  type GuestIdType,
  type HousekeepingStatus,
  type StayStatus,
} from '../../domain/constants'
import { ChangeRoomDialog } from './change-room-dialog'
import { EditStayDatesDialog } from './edit-stay-dates-dialog'

type StayDetailData = {
  stay: {
    id: string
    facilityId: string | null
    facilityName: string | null
    roomId: string | null
    roomCode: string | null
    checkInDate: string | null
    checkOutDate: string | null
    status: StayStatus
    contactChannel: ContactChannel
    contactHandle: string
    note: string
  }
  guests: {
    id: string
    isPrimary: boolean
    fullName: string
    nationality: string
    phone: string
    email: string
    idType: GuestIdType
    idNumber: string
    isVisaFree: boolean
    visaExpiry: string | null
    note: string
    files: { id: string; name: string; meta: unknown }[]
  }[]
  tasks: {
    id: string
    roomCode: string
    scheduledDate: string
    source: string
    status: HousekeepingStatus
    assignedName: string | null
    note: string
  }[]
}

const DOC_KIND_LABELS: Record<string, string> = {
  id_front: 'Passport / CCCD',
  entry_stamp: 'Dấu nhập cảnh',
  visa: 'Visa',
}

export function StayDetail({
  detail,
  facilityRooms,
}: {
  detail: StayDetailData
  facilityRooms: { id: string; code: string }[]
}) {
  const { pending, error, ok, run } = useRun()
  const { stay, guests, tasks } = detail

  const [changeRoomOpen, setChangeRoomOpen] = useState(false)
  const [editDatesOpen, setEditDatesOpen] = useState(false)
  const [guestDialogOpen, setGuestDialogOpen] = useState(false)
  const [editingGuestId, setEditingGuestId] = useState<string | undefined>(undefined)
  const [gName, setGName] = useState('')
  const [gNat, setGNat] = useState('')
  const [gPhone, setGPhone] = useState('')
  const [gEmail, setGEmail] = useState('')
  const [gIdType, setGIdType] = useState<GuestIdType>('passport')
  const [gIdNum, setGIdNum] = useState('')
  const [gVisaFree, setGVisaFree] = useState(false)
  const [gVisaExp, setGVisaExp] = useState('')

  const [contactChannel, setContactChannel] = useState<ContactChannel>(stay.contactChannel)
  const [contactHandle, setContactHandle] = useState(stay.contactHandle)
  const [note, setNote] = useState(stay.note)

  function openGuestModal(g?: StayDetailData['guests'][number]) {
    setEditingGuestId(g?.id)
    setGName(g?.fullName ?? '')
    setGNat(g?.nationality ?? '')
    setGPhone(g?.phone ?? '')
    setGEmail(g?.email ?? '')
    setGIdType(g?.idType ?? 'passport')
    setGIdNum(g?.idNumber ?? '')
    setGVisaFree(g?.isVisaFree ?? false)
    setGVisaExp(g?.visaExpiry ?? '')
    setGuestDialogOpen(true)
  }

  function saveGuest(e: React.FormEvent) {
    e.preventDefault()
    run(async () => {
      const res = await upsertShortTermGuestAction({
        id: editingGuestId,
        stayId: stay.id,
        fullName: gName,
        nationality: gNat,
        phone: gPhone,
        email: gEmail,
        idType: gIdType,
        idNumber: gIdNum,
        isVisaFree: gVisaFree,
        visaExpiry: gVisaFree ? null : gVisaExp || null,
      })
      if (res.ok) setGuestDialogOpen(false)
      return res
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs text-muted-foreground">
            <Link href="/short-term-guests" className="hover:underline">
              Khách ngắn hạn
            </Link>{' '}
            / Chi tiết lượt lưu trú
          </div>
          <h1 className="mt-1 text-xl font-semibold">
            {stay.roomCode && stay.facilityName
              ? `Phòng ${stay.roomCode} · ${stay.facilityName}`
              : (guests[0]?.fullName ?? 'Hồ sơ khách ngắn hạn')}
          </h1>
          <p className="text-sm text-muted-foreground tabular-nums">
            {stay.checkInDate && stay.checkOutDate
              ? `${formatDateVN(stay.checkInDate)} → ${formatDateVN(stay.checkOutDate)} · `
              : ''}
            <span className="font-medium text-foreground">{STAY_STATUS_LABELS[stay.status]}</span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {stay.status === 'checked_in' && (
            <>
              {stay.facilityId && stay.roomId && (
                <Button variant="outline" onClick={() => setChangeRoomOpen(true)} disabled={pending}>
                  Đổi phòng
                </Button>
              )}
              {stay.checkInDate && stay.checkOutDate && (
                <Button variant="outline" onClick={() => setEditDatesOpen(true)} disabled={pending}>
                  Sửa ngày / Gia hạn
                </Button>
              )}
              <Button onClick={() => run(() => checkoutShortTermStayAction({ stayId: stay.id }))} disabled={pending}>
                Đã trả phòng
              </Button>
              <Button
                variant="destructive"
                onClick={() => run(() => cancelShortTermStayAction({ stayId: stay.id }))}
                disabled={pending}
              >
                Huỷ lượt ở
              </Button>
            </>
          )}
        </div>
      </div>

      <Msg error={error} ok={ok} />

      <div className="rounded-2xl border border-border/70 bg-card p-4">
        <h2 className="mb-3 text-sm font-semibold">Thông tin liên hệ & Ghi chú</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label>Kênh nhắn tin</Label>
            <Select
              value={contactChannel}
              items={CONTACT_CHANNELS.map((c) => ({ value: c, label: CONTACT_CHANNEL_LABELS[c] }))}
              onValueChange={(v) => v && setContactChannel(v as ContactChannel)}
            >
              <SelectTrigger className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CONTACT_CHANNELS.map((c) => (
                  <SelectItem key={c} value={c}>
                    {CONTACT_CHANNEL_LABELS[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>SĐT / ID liên hệ</Label>
            <Input value={contactHandle} onChange={(e) => setContactHandle(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-3">
            <Label>Ghi chú</Label>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
          </div>
        </div>
        <div className="mt-3 flex justify-end">
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() =>
              run(() => updateShortTermStayContactAction({ stayId: stay.id, contactChannel, contactHandle, note }))
            }
          >
            Lưu liên hệ
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Khách trong phòng ({guests.length})</h2>
          <Button size="sm" variant="outline" onClick={() => openGuestModal()}>
            <Plus className="mr-1 size-4" /> Thêm khách
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {guests.map((g) => (
            <div key={g.id} className="space-y-3 rounded-2xl border border-border/70 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">
                    {g.fullName}{' '}
                    {g.isPrimary && (
                      <span className="ml-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">Đại diện</span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {[g.nationality, g.phone, g.email].filter(Boolean).join(' · ') || 'Chưa bổ sung liên hệ'}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" onClick={() => openGuestModal(g)}>
                    Sửa
                  </Button>
                  {guests.length > 1 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => run(() => removeShortTermGuestAction({ stayId: stay.id, guestId: g.id }))}
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-muted-foreground">{GUEST_ID_TYPE_LABELS[g.idType]}:</span>{' '}
                  <span className="font-medium">{g.idNumber || '—'}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Visa:</span>{' '}
                  <span className="font-medium">
                    {g.isVisaFree ? 'Miễn thị thực (Visa-free)' : g.visaExpiry ? formatDateVN(g.visaExpiry) : '—'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <FileUpload
                  ownerType="short_term_guest_document"
                  ownerId={g.id}
                  meta={{ docKind: 'id_front' }}
                  label="+ Passport/CCCD"
                  size="xs"
                  variant="outline"
                />
                <FileUpload
                  ownerType="short_term_guest_document"
                  ownerId={g.id}
                  meta={{ docKind: 'entry_stamp' }}
                  label="+ Dấu nhập cảnh"
                  size="xs"
                  variant="outline"
                />
                {!g.isVisaFree && (
                  <FileUpload
                    ownerType="short_term_guest_document"
                    ownerId={g.id}
                    meta={{ docKind: 'visa' }}
                    label="+ Ảnh Visa"
                    size="xs"
                    variant="outline"
                  />
                )}
              </div>

              {g.files.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {g.files.map((f) => {
                    const kind = (f.meta as { docKind?: string } | null)?.docKind
                    return (
                      <div
                        key={f.id}
                        className="inline-flex items-center gap-1 rounded-lg border border-border/70 px-2 py-1 text-xs"
                      >
                        <a
                          href={`/api/files/${f.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 hover:underline"
                        >
                          {DOC_KIND_LABELS[kind ?? ''] ?? f.name}
                          <ExternalLink className="size-3" />
                        </a>
                        <button
                          type="button"
                          aria-label="Xoá ảnh"
                          disabled={pending}
                          onClick={() => run(() => deleteFileAction(f.id))}
                          className="ml-0.5 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                        >
                          <X className="size-3" />
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Lịch sử dọn phòng ({tasks.length})</h2>
          <Link href="/housekeeping" className="text-sm text-primary hover:underline">
            Mở Lịch dọn phòng
          </Link>
        </div>
        <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
          {tasks.length === 0 ? (
            <div className="p-4 text-sm text-muted-foreground">Chưa có lượt dọn nào cho lượt lưu trú này.</div>
          ) : (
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
                {tasks.map((t) => (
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
          )}
        </div>
      </div>

      {stay.facilityId && stay.roomId && (
        <ChangeRoomDialog
          key={stay.roomId}
          open={changeRoomOpen}
          onOpenChange={setChangeRoomOpen}
          stayId={stay.id}
          currentRoomId={stay.roomId}
          rooms={facilityRooms}
        />
      )}
      {stay.checkInDate && stay.checkOutDate && (
        <EditStayDatesDialog
          key={`${stay.checkInDate}-${stay.checkOutDate}`}
          open={editDatesOpen}
          onOpenChange={setEditDatesOpen}
          stayId={stay.id}
          checkInDate={stay.checkInDate}
          checkOutDate={stay.checkOutDate}
        />
      )}

      <FormDialog
        title={editingGuestId ? 'Sửa thông tin khách' : 'Thêm khách vào phòng'}
        open={guestDialogOpen}
        onOpenChange={setGuestDialogOpen}
        size="md"
      >
        <form onSubmit={saveGuest} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Họ tên *</Label>
              <Input required value={gName} onChange={(e) => setGName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Quốc tịch</Label>
              <Input value={gNat} onChange={(e) => setGNat(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Loại giấy tờ</Label>
              <Select
                value={gIdType}
                items={GUEST_ID_TYPES.map((t) => ({ value: t, label: GUEST_ID_TYPE_LABELS[t] }))}
                onValueChange={(v) => v && setGIdType(v as GuestIdType)}
              >
                <SelectTrigger className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GUEST_ID_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {GUEST_ID_TYPE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Số giấy tờ</Label>
              <Input value={gIdNum} onChange={(e) => setGIdNum(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Số điện thoại</Label>
              <Input value={gPhone} onChange={(e) => setGPhone(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input value={gEmail} onChange={(e) => setGEmail(e.target.value)} />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={gVisaFree}
              onChange={(e) => {
                setGVisaFree(e.target.checked)
                if (e.target.checked) setGVisaExp('')
              }}
            />
            Miễn thị thực (Visa-free)
          </label>

          {!gVisaFree && (
            <DateField id="guest-visa-exp" label="Ngày hết hạn Visa" value={gVisaExp} onValueChange={setGVisaExp} />
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setGuestDialogOpen(false)}>
              Đóng
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? 'Đang lưu…' : 'Lưu khách'}
            </Button>
          </div>
        </form>
      </FormDialog>
    </div>
  )
}
