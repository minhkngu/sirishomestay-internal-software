'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { DateField } from '@/components/date-field'
import { useInRouteModal } from '@/components/route-modal-context'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Msg } from '@/components/use-run'
import { uploadOne } from '@/modules/platform/ui'
import { CustomerPicker } from '@/modules/tenants/ui'
import type { CustomerPick } from '@/modules/tenants'
import { createShortTermStayAction } from '../../actions'
import {
  CONTACT_CHANNEL_LABELS,
  CONTACT_CHANNELS,
  GUEST_ID_TYPE_LABELS,
  GUEST_ID_TYPES,
  type ContactChannel,
  type GuestIdType,
} from '../../domain/constants'

export function NewStayForm(_props?: {
  facilities?: { id: string; name: string }[]
  rooms?: { id: string; facilityId: string; code: string }[]
}) {
  void _props
  const router = useRouter()
  const inModal = useInRouteModal()

  const [picked, setPicked] = useState<CustomerPick | null>(null)
  const [fullName, setFullName] = useState('')
  const [nationality, setNationality] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [idType, setIdType] = useState<GuestIdType>('passport')
  const [idNumber, setIdNumber] = useState('')
  const [isVisaFree, setIsVisaFree] = useState(false)
  const [visaExpiry, setVisaExpiry] = useState('')
  const [idFrontFile, setIdFrontFile] = useState<File | null>(null)
  const [entryStampFile, setEntryStampFile] = useState<File | null>(null)
  const [visaFile, setVisaFile] = useState<File | null>(null)

  const [contactChannel, setContactChannel] = useState<ContactChannel>('zalo')
  const [contactHandle, setContactHandle] = useState('')
  const [note, setNote] = useState('')

  const [createdStay, setCreatedStay] = useState<{ id: string; guestIds: string[] } | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setPending(true)
    setError(null)
    try {
      let target = createdStay
      if (!target) {
        const res = await createShortTermStayAction({
          contactChannel,
          contactHandle,
          note,
          guests: [
            {
              isPrimary: true,
              tenantId: picked?.id,
              fullName,
              nationality,
              phone,
              email,
              idType,
              idNumber,
              isVisaFree,
              visaExpiry: isVisaFree ? null : visaExpiry || null,
            },
          ],
        })

        if (!res.ok) {
          setError(res.error)
          setPending(false)
          return
        }
        target = res.data
        setCreatedStay(target)
      }

      const guestId = target.guestIds[0]
      if (guestId) {
        const uploadJobs: Promise<unknown>[] = []
        if (idFrontFile) {
          uploadJobs.push(
            uploadOne(idFrontFile, 'short_term_guest_document', guestId, idFrontFile.name, { docKind: 'id_front' }),
          )
        }
        if (entryStampFile) {
          uploadJobs.push(
            uploadOne(entryStampFile, 'short_term_guest_document', guestId, entryStampFile.name, {
              docKind: 'entry_stamp',
            }),
          )
        }
        if (!isVisaFree && visaFile) {
          uploadJobs.push(uploadOne(visaFile, 'short_term_guest_document', guestId, visaFile.name, { docKind: 'visa' }))
        }
        if (uploadJobs.length > 0) await Promise.all(uploadJobs)
      }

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
      <div className="space-y-3 rounded-xl border border-border/70 bg-card p-3.5">
        <h3 className="text-sm font-semibold">Thông tin khách</h3>
        <CustomerPicker
          purpose="stay"
          value={picked}
          onChange={(p) => {
            setPicked(p)
            if (p) {
              setFullName(p.displayName)
              setNationality(p.nationality ?? '')
              // giấy tờ bị che (không đủ quyền) thì để trống, máy chủ vẫn nối đúng hồ sơ theo mã khách
              if (p.document && !p.document.includes('•')) setIdNumber(p.document)
            }
          }}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="g-name">Họ tên *</Label>
            <Input
              id="g-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nhập họ tên"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="g-nat">Quốc tịch</Label>
            <Input
              id="g-nat"
              value={nationality}
              onChange={(e) => setNationality(e.target.value)}
              placeholder="Ví dụ: Việt Nam, Hàn Quốc..."
            />
          </div>
          <div className="space-y-1.5">
            <Label>Loại giấy tờ</Label>
            <Select
              value={idType}
              items={GUEST_ID_TYPES.map((t) => ({ value: t, label: GUEST_ID_TYPE_LABELS[t] }))}
              onValueChange={(v) => v && setIdType(v as GuestIdType)}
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
            <Label htmlFor="g-idnum">Số Passport / CCCD</Label>
            <Input id="g-idnum" value={idNumber} onChange={(e) => setIdNumber(e.target.value)} placeholder="Tuỳ chọn" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="g-phone">Số điện thoại</Label>
            <Input id="g-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="g-email">Email</Label>
            <Input id="g-email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        </div>

        <label className="flex items-center gap-2 pt-1 text-sm">
          <input
            type="checkbox"
            checked={isVisaFree}
            onChange={(e) => {
              setIsVisaFree(e.target.checked)
              if (e.target.checked) setVisaExpiry('')
            }}
          />
          Miễn thị thực (Visa-free)
        </label>

        {!isVisaFree && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DateField id="visa-exp" label="Ngày hết hạn Visa" value={visaExpiry} onValueChange={setVisaExpiry} />
            <div className="space-y-1.5">
              <Label>Ảnh Visa</Label>
              <Input type="file" accept="image/*" onChange={(e) => setVisaFile(e.target.files?.[0] ?? null)} />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Ảnh Passport / CCCD</Label>
            <Input type="file" accept="image/*" onChange={(e) => setIdFrontFile(e.target.files?.[0] ?? null)} />
          </div>
          <div className="space-y-1.5">
            <Label>Ảnh dấu nhập cảnh</Label>
            <Input type="file" accept="image/*" onChange={(e) => setEntryStampFile(e.target.files?.[0] ?? null)} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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

      <div className="space-y-1.5">
        <Label htmlFor="st-note">Ghi chú</Label>
        <Textarea id="st-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
      </div>

      <Msg error={error} ok={null} />

      <div className="flex justify-end gap-2">
        {inModal && (
          <Button type="button" variant="outline" onClick={() => router.back()} disabled={pending}>
            Huỷ
          </Button>
        )}
        <Button type="submit" disabled={pending}>
          {pending ? 'Đang lưu…' : 'Lưu hồ sơ khách'}
        </Button>
      </div>
    </form>
  )
}
