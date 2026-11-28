'use client'

import { useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Trash2 } from 'lucide-react'
import { DateField } from '@/components/date-field'
import { useInRouteModal } from '@/components/route-modal-context'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Msg } from '@/components/use-run'
import { addDays, formatDateVN, todayVN } from '@/domain/dates'
import { uploadOne } from '@/modules/platform/ui'
import { createShortTermStayAction } from '../../actions'
import {
  CONTACT_CHANNEL_LABELS,
  CONTACT_CHANNELS,
  GUEST_ID_TYPE_LABELS,
  GUEST_ID_TYPES,
  type ContactChannel,
  type GuestIdType,
} from '../../domain/constants'
import { generateInitialCleaningDates } from '../../domain/housekeeping-schedule'

type GuestDraft = {
  key: string
  fullName: string
  nationality: string
  phone: string
  email: string
  idType: GuestIdType
  idNumber: string
  isVisaFree: boolean
  visaExpiry: string
  idFrontFile: File | null
  entryStampFile: File | null
  visaFile: File | null
}

const emptyGuest = (key: string): GuestDraft => ({
  key,
  fullName: '',
  nationality: '',
  phone: '',
  email: '',
  idType: 'passport',
  idNumber: '',
  isVisaFree: false,
  visaExpiry: '',
  idFrontFile: null,
  entryStampFile: null,
  visaFile: null,
})

export function NewStayForm({
  facilities,
  rooms,
}: {
  facilities: { id: string; name: string }[]
  rooms: { id: string; facilityId: string; code: string }[]
}) {
  const router = useRouter()
  const inModal = useInRouteModal()

  const today = todayVN()
  const [facilityId, setFacilityId] = useState(facilities[0]?.id ?? '')
  const facilityRooms = useMemo(() => rooms.filter((r) => r.facilityId === facilityId), [rooms, facilityId])
  const [roomId, setRoomId] = useState(facilityRooms[0]?.id ?? '')
  const [checkInDate, setCheckInDate] = useState(today)
  const [checkOutDate, setCheckOutDate] = useState(addDays(today, 5))
  const [contactChannel, setContactChannel] = useState<ContactChannel>('zalo')
  const [contactHandle, setContactHandle] = useState('')
  const [note, setNote] = useState('')
  const nextGuestId = useRef(1)
  const [guests, setGuests] = useState<GuestDraft[]>(() => [emptyGuest('g-0')])
  const [createdStay, setCreatedStay] = useState<{ id: string; guestIds: string[] } | null>(null)

  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const previewDates = useMemo(() => {
    if (!checkInDate || !checkOutDate || checkOutDate <= checkInDate) return []
    return generateInitialCleaningDates(checkInDate, checkOutDate)
  }, [checkInDate, checkOutDate])

  function handleFacilityChange(fid: string) {
    setFacilityId(fid)
    const firstRoom = rooms.find((r) => r.facilityId === fid)
    setRoomId(firstRoom?.id ?? '')
  }

  function updateGuest(key: string, patch: Partial<GuestDraft>) {
    setGuests((prev) => prev.map((g) => (g.key === key ? { ...g, ...patch } : g)))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setPending(true)
    setError(null)
    try {
      let target = createdStay
      if (!target) {
        const res = await createShortTermStayAction({
          facilityId,
          roomId,
          checkInDate,
          checkOutDate,
          contactChannel,
          contactHandle,
          note,
          guests: guests.map((g, idx) => ({
            isPrimary: idx === 0,
            fullName: g.fullName,
            nationality: g.nationality,
            phone: g.phone,
            email: g.email,
            idType: g.idType,
            idNumber: g.idNumber,
            isVisaFree: g.isVisaFree,
            visaExpiry: g.isVisaFree ? null : g.visaExpiry || null,
          })),
        })

        if (!res.ok) {
          setError(res.error)
          setPending(false)
          return
        }
        target = res.data
        setCreatedStay(target)
      }

      const uploadJobs: Promise<unknown>[] = []
      guests.forEach((g, idx) => {
        const guestId = target.guestIds[idx]
        if (!guestId) return
        if (g.idFrontFile) {
          uploadJobs.push(
            uploadOne(g.idFrontFile, 'short_term_guest_document', guestId, g.idFrontFile.name, { docKind: 'id_front' }),
          )
        }
        if (g.entryStampFile) {
          uploadJobs.push(
            uploadOne(g.entryStampFile, 'short_term_guest_document', guestId, g.entryStampFile.name, {
              docKind: 'entry_stamp',
            }),
          )
        }
        if (!g.isVisaFree && g.visaFile) {
          uploadJobs.push(
            uploadOne(g.visaFile, 'short_term_guest_document', guestId, g.visaFile.name, { docKind: 'visa' }),
          )
        }
      })
      if (uploadJobs.length > 0) await Promise.all(uploadJobs)

      router.refresh()
      if (inModal) router.back()
      else router.push(`/short-term-guests/${target.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu hồ sơ khách ngắn hạn')
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Cơ sở</Label>
          <Select
            value={facilityId}
            items={facilities.map((f) => ({ value: f.id, label: f.name }))}
            onValueChange={(v) => v && handleFacilityChange(v)}
          >
            <SelectTrigger className="h-9 w-full">
              <SelectValue placeholder="Chọn cơ sở" />
            </SelectTrigger>
            <SelectContent>
              {facilities.map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Phòng</Label>
          <Select
            value={roomId}
            items={facilityRooms.map((r) => ({ value: r.id, label: `Phòng ${r.code}` }))}
            onValueChange={(v) => v && setRoomId(v)}
          >
            <SelectTrigger className="h-9 w-full">
              <SelectValue placeholder="Chọn phòng" />
            </SelectTrigger>
            <SelectContent>
              {facilityRooms.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  Phòng {r.code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DateField id="st-checkin" label="Ngày nhận phòng" value={checkInDate} onValueChange={setCheckInDate} />
        <DateField id="st-checkout" label="Ngày trả phòng" value={checkOutDate} onValueChange={setCheckOutDate} />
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
        <div className="space-y-1.5">
          <Label htmlFor="st-handle">SĐT / ID liên hệ</Label>
          <Input
            id="st-handle"
            value={contactHandle}
            onChange={(e) => setContactHandle(e.target.value)}
            placeholder="Ví dụ: 0901234567 hoặc @username"
          />
        </div>
      </div>

      <div className="rounded-xl border border-border/70 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
        {previewDates.length > 0 ? (
          <span>
            Lịch dọn tự động dự kiến (mỗi 4 ngày):{' '}
            <strong className="text-foreground">{previewDates.map((d) => formatDateVN(d)).join(', ')}</strong>
          </span>
        ) : (
          <span>Lưu trú ≤ 4 ngày: không tự sinh lượt dọn định kỳ (có thể thêm thủ công ở Lịch dọn phòng).</span>
        )}
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Danh sách khách ({guests.length})</h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              const id = `g-${nextGuestId.current++}`
              setGuests((prev) => [...prev, emptyGuest(id)])
            }}
          >
            <Plus className="mr-1 size-4" /> Thêm khách
          </Button>
        </div>

        {guests.map((g, idx) => (
          <div key={g.key} className="space-y-3 rounded-xl border border-border/70 bg-card p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                {idx === 0 ? 'Khách đại diện' : `Khách ${idx + 1}`}
              </span>
              {guests.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setGuests((prev) => prev.filter((x) => x.key !== g.key))}
                >
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Họ tên *</Label>
                <Input
                  required
                  value={g.fullName}
                  onChange={(e) => updateGuest(g.key, { fullName: e.target.value })}
                  placeholder="Nhập họ tên"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Quốc tịch</Label>
                <Input
                  value={g.nationality}
                  onChange={(e) => updateGuest(g.key, { nationality: e.target.value })}
                  placeholder="Ví dụ: Việt Nam, Hàn Quốc..."
                />
              </div>
              <div className="space-y-1.5">
                <Label>Loại giấy tờ</Label>
                <Select
                  value={g.idType}
                  items={GUEST_ID_TYPES.map((t) => ({ value: t, label: GUEST_ID_TYPE_LABELS[t] }))}
                  onValueChange={(v) => v && updateGuest(g.key, { idType: v as GuestIdType })}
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
                <Label>Số Passport / CCCD</Label>
                <Input
                  value={g.idNumber}
                  onChange={(e) => updateGuest(g.key, { idNumber: e.target.value })}
                  placeholder="Tuỳ chọn"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Số điện thoại</Label>
                <Input value={g.phone} onChange={(e) => updateGuest(g.key, { phone: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Email</Label>
                <Input value={g.email} onChange={(e) => updateGuest(g.key, { email: e.target.value })} />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={g.isVisaFree}
                  onChange={(e) =>
                    updateGuest(g.key, {
                      isVisaFree: e.target.checked,
                      ...(e.target.checked ? { visaExpiry: '', visaFile: null } : {}),
                    })
                  }
                />
                Miễn thị thực (Visa-free)
              </label>
            </div>

            {!g.isVisaFree && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <DateField
                  id={`visa-exp-${g.key}`}
                  label="Ngày hết hạn Visa"
                  value={g.visaExpiry}
                  onValueChange={(v) => updateGuest(g.key, { visaExpiry: v })}
                />
                <div className="space-y-1.5">
                  <Label>Ảnh Visa</Label>
                  <Input
                    type="file"
                    accept="image/*"
                    onChange={(e) => updateGuest(g.key, { visaFile: e.target.files?.[0] ?? null })}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Ảnh Passport / CCCD</Label>
                <Input
                  type="file"
                  accept="image/*"
                  onChange={(e) => updateGuest(g.key, { idFrontFile: e.target.files?.[0] ?? null })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Ảnh dấu nhập cảnh</Label>
                <Input
                  type="file"
                  accept="image/*"
                  onChange={(e) => updateGuest(g.key, { entryStampFile: e.target.files?.[0] ?? null })}
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="st-note">Ghi chú lượt ở</Label>
        <Textarea id="st-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
      </div>

      <Msg error={error} ok={null} />

      <div className="flex justify-end gap-2">
        {inModal && (
          <Button type="button" variant="outline" onClick={() => router.back()} disabled={pending}>
            Huỷ
          </Button>
        )}
        <Button type="submit" disabled={pending || !facilityId || !roomId}>
          {pending ? 'Đang lưu…' : 'Lưu hồ sơ'}
        </Button>
      </div>
    </form>
  )
}
