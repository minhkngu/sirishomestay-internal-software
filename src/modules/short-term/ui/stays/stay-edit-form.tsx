'use client'

import { useState } from 'react'
import { ArrowSquareOutIcon as ExternalLink } from '@phosphor-icons/react/ssr'
import { DateField } from '@/components/date-field'
import { RowRemoveButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Msg, useRun } from '@/components/use-run'
import { deleteFileAction } from '@/modules/platform/actions'
import { FileUpload } from '@/modules/platform/ui'
import { updateShortTermStayContactAction, upsertShortTermGuestAction } from '../../actions'
import {
  CONTACT_CHANNEL_LABELS,
  CONTACT_CHANNELS,
  GUEST_ID_TYPE_LABELS,
  GUEST_ID_TYPES,
  type ContactChannel,
  type GuestIdType,
} from '../../domain/constants'
import { DOC_KIND_LABELS, type StayDetailData } from './stay-detail-types'

/** Form sửa toàn bộ hồ sơ khách ngắn hạn (thông tin khách, liên hệ, ghi chú, giấy tờ) trong một chỗ. */
export function StayEditForm({
  detail,
  onDone,
  onCancel,
}: {
  detail: StayDetailData
  /** Gọi sau khi lưu xong. */
  onDone: () => void
  onCancel: () => void
}) {
  const { pending, error, ok, run } = useRun()
  const { stay, guests } = detail
  const guest = guests[0]
  const [gName, setGName] = useState(guest?.fullName ?? '')
  const [gNat, setGNat] = useState(guest?.nationality ?? '')
  const [gPhone, setGPhone] = useState(guest?.phone ?? '')
  const [gEmail, setGEmail] = useState(guest?.email ?? '')
  const [gIdType, setGIdType] = useState<GuestIdType>(guest?.idType ?? 'passport')
  const [gIdNum, setGIdNum] = useState(guest?.idNumber ?? '')
  const [gVisaFree, setGVisaFree] = useState(guest?.isVisaFree ?? false)
  const [gVisaExp, setGVisaExp] = useState(guest?.visaExpiry ?? '')
  const [contactChannel, setContactChannel] = useState<ContactChannel>(stay.contactChannel)
  const [contactHandle, setContactHandle] = useState(stay.contactHandle)
  const [note, setNote] = useState(stay.note)

  function saveAll(e: React.FormEvent) {
    e.preventDefault()
    run(async () => {
      if (guest) {
        const g = await upsertShortTermGuestAction({
          id: guest.id,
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
        if (!g.ok) return g
      }
      const c = await updateShortTermStayContactAction({ stayId: stay.id, contactChannel, contactHandle, note })
      if (c.ok) onDone()
      return c
    })
  }

  return (
    <>
      <Msg error={error} ok={ok} />
      <form onSubmit={saveAll} className="space-y-4">
        {guest && (
          <>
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
          </>
        )}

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

        {guest && (
          <div className="space-y-2 border-t border-border/60 pt-3">
            <div className="text-xs font-medium text-muted-foreground">Giấy tờ đính kèm</div>
            <div className="flex flex-wrap gap-2">
              <FileUpload
                ownerType="short_term_guest_document"
                ownerId={guest.id}
                accept="image/*"
                label="Tải ảnh Passport / CCCD"
                meta={{ docKind: 'id_front' }}
              />
              <FileUpload
                ownerType="short_term_guest_document"
                ownerId={guest.id}
                accept="image/*"
                label="Tải dấu nhập cảnh"
                meta={{ docKind: 'entry_stamp' }}
              />
              {!gVisaFree && (
                <FileUpload
                  ownerType="short_term_guest_document"
                  ownerId={guest.id}
                  accept="image/*"
                  label="Tải ảnh Visa"
                  meta={{ docKind: 'visa' }}
                />
              )}
            </div>
            {guest.files.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {guest.files.map((f) => {
                  const kind = (f.meta as { docKind?: string } | null)?.docKind
                  return (
                    <div
                      key={f.id}
                      className="inline-flex items-center gap-1 rounded-lg border border-border/70 px-2.5 py-1 text-xs"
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
                      <RowRemoveButton
                        label="Xoá ảnh"
                        onClick={() => run(() => deleteFileAction(f.id))}
                        disabled={pending}
                      />
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Đóng
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? 'Đang lưu…' : 'Lưu thay đổi'}
          </Button>
        </div>
      </form>
    </>
  )
}
