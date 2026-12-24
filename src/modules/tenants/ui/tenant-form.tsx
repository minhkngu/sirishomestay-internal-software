'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { DateField } from '@/components/date-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CONTACT_CHANNEL_LABELS, CONTACT_CHANNELS } from '@/domain/contact-channel'
import { uploadOne } from '@/modules/platform/ui'
import { cn } from '@/lib/utils'
import { formatPhoneDisplay, normalizePhone } from '@/domain/phone'
import { TENANT_KIND_LABELS, type TenantKind } from '@/domain/tenant-kind'
import { TENANT_DOC_KIND_LABELS, TENANT_DOC_KINDS, type TenantDocKind } from '../domain/doc-kinds'
import { createTenantAction, updateTenantAction } from '../server/tenants/actions'

type Kind = TenantKind
type FormKind = Exclude<Kind, 'unclassified'>
type Field = { key: string; label: string; type?: 'date' | 'text' }

const NO_CHANNEL = 'none'
const CHANNEL_ITEMS = [
  { value: NO_CHANNEL, label: 'Không dùng' },
  ...CONTACT_CHANNELS.map((c) => ({ value: c as string, label: CONTACT_CHANNEL_LABELS[c] })),
]

const FIELDS: Record<Exclude<Kind, 'unclassified'>, Field[]> = {
  foreign: [
    { key: 'fullName', label: 'Họ tên' },
    { key: 'nationality', label: 'Quốc tịch' },
    { key: 'passportNumber', label: 'Số passport' },
    { key: 'passportExpiry', label: 'Hết hạn passport', type: 'date' },
    { key: 'visaType', label: 'Loại visa' },
    { key: 'visaExpiry', label: 'Hết hạn visa', type: 'date' },
    { key: 'dateOfBirth', label: 'Ngày sinh', type: 'date' },
    { key: 'phone', label: 'Số điện thoại' },
    { key: 'email', label: 'Email' },
  ],
  vietnamese: [
    { key: 'fullName', label: 'Họ tên' },
    { key: 'idNumber', label: 'Số CCCD' },
    { key: 'idIssueDate', label: 'Ngày cấp', type: 'date' },
    { key: 'idIssuePlace', label: 'Nơi cấp' },
    { key: 'dateOfBirth', label: 'Ngày sinh', type: 'date' },
    { key: 'permanentAddress', label: 'Địa chỉ thường trú' },
    { key: 'phone', label: 'Số điện thoại' },
    { key: 'email', label: 'Email' },
  ],
  company: [
    { key: 'companyName', label: 'Tên công ty' },
    { key: 'taxCode', label: 'Mã số thuế' },
    { key: 'companyAddress', label: 'Địa chỉ' },
    { key: 'representative', label: 'Người đại diện' },
    { key: 'contactPerson', label: 'Người liên hệ' },
    { key: 'phone', label: 'Số điện thoại (tuỳ chọn)' },
    { key: 'email', label: 'Email' },
  ],
}

export type CreatedTenant = {
  id: string
  name: string
  idNumber: string | null
  phone: string | null
  isCompany: boolean
  draft?: Record<string, unknown>
}

type Props = {
  facilities?: { id: string; name: string }[]
  /** Dùng trong popup tạo nhanh: tạo xong gọi hàm này thay vì chuyển sang trang khách. */
  onCreated?: (tenant: CreatedTenant) => void
  /** Dùng khi sửa trong popup: lưu xong gọi hàm này thay vì điều hướng. */
  onSaved?: () => void
  /** Không tạo ngay: chỉ trả bản nháp qua onCreated để nơi gọi tạo khi lưu. */
  deferCreate?: boolean
  /** Chỉ cho chọn các loại khách này (mặc định cả ba). */
  kinds?: FormKind[]
  /** Bỏ khung card khi form đã nằm trong popup. */
  bare?: boolean
  tenant?: { id: string; kind: Kind; homeFacilityId: string | null; note: string } & Record<string, unknown>
}

export function TenantForm({ tenant, onCreated, onSaved, kinds, deferCreate, bare = false }: Props) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [kind, setKind] = useState<FormKind>(
    tenant?.kind && tenant.kind !== 'unclassified' ? tenant.kind : (kinds?.[0] ?? 'foreign'),
  )
  const [note, setNote] = useState(tenant?.note ?? '')
  const [values, setValues] = useState<Record<string, string>>(() => {
    const v: Record<string, string> = {}
    if (tenant) for (const [k, val] of Object.entries(tenant)) if (typeof val === 'string') v[k] = val
    return v
  })
  const [error, setError] = useState<string | null>(null)
  const [fe, setFe] = useState<Record<string, string>>({})
  const [visaFree, setVisaFree] = useState(tenant?.isVisaFree === true)
  const [docFiles, setDocFiles] = useState<Partial<Record<TenantDocKind, File>>>({})
  // Đã tạo hồ sơ nhưng tải ảnh lỗi: lần bấm sau sửa đúng hồ sơ đó, không tạo trùng
  const [createdId, setCreatedId] = useState<string | null>(null)
  const editingId = tenant?.id ?? createdId
  const withDocs = !(deferCreate && !tenant) && kind !== 'company'
  const docKinds = TENANT_DOC_KINDS.filter(
    (k) => k === 'id_front' || (kind === 'foreign' && !(k === 'visa' && visaFree)),
  )

  async function uploadDocs(tenantId: string) {
    for (const docKind of docKinds) {
      const file = docFiles[docKind]
      if (!file) continue
      await uploadOne(file, 'tenant_document', tenantId, TENANT_DOC_KIND_LABELS[docKind], { docKind })
      setDocFiles((f) => ({ ...f, [docKind]: undefined }))
    }
  }

  /** Sửa ô nào thì lỗi của ô đó tự mất; hết lỗi ô thì dòng báo chung cũng tắt. */
  function setField(key: string, next: string) {
    setValues((v) => ({ ...v, [key]: next }))
    if (!fe[key]) return
    const rest = { ...fe }
    delete rest[key]
    setFe(rest)
    if (Object.keys(rest).length === 0) setError(null)
  }

  function submit() {
    setError(null)
    setFe({})
    start(async () => {
      const payload = {
        kind,
        homeFacilityId: tenant?.homeFacilityId ?? null,
        note,
        contactChannel: values.contactChannel ?? '',
        contactHandle: values.contactHandle ?? '',
        isVisaFree: kind === 'foreign' && visaFree,
        ...Object.fromEntries(FIELDS[kind].map((f) => [f.key, values[f.key] ?? ''])),
      }
      if (deferCreate && onCreated && !tenant) {
        onCreated({
          id: `draft-${crypto.randomUUID()}`,
          name: values.fullName || values.companyName || '',
          idNumber: values.idNumber || values.passportNumber || values.taxCode || null,
          phone: values.phone || null,
          isCompany: kind === 'company',
          draft: payload,
        })
        return
      }
      const r = editingId ? await updateTenantAction(editingId, payload) : await createTenantAction(payload)
      if (!r.ok) {
        setError(r.error)
        setFe(r.fieldErrors ?? {})
        return
      }
      const id = (r.data as { id: string }).id
      if (!tenant) setCreatedId(id)
      if (withDocs) {
        try {
          await uploadDocs(id)
        } catch (e) {
          setError(`Đã lưu hồ sơ nhưng chưa tải được ảnh: ${e instanceof Error ? e.message : 'lỗi tải tệp'}`)
          router.refresh()
          return
        }
      }
      if (onCreated && !tenant) {
        onCreated({
          id,
          name: values.fullName || values.companyName || '',
          idNumber: values.idNumber || values.passportNumber || values.taxCode || null,
          phone: values.phone || null,
          isCompany: kind === 'company',
        })
        return
      }
      if (tenant && onSaved) {
        onSaved()
        router.refresh()
        return
      }
      router.push(`/tenants/${id}`)
      router.refresh()
    })
  }

  return (
    <div className={bare ? 'space-y-4' : 'max-w-2xl space-y-4 rounded-2xl border border-border/80 bg-card p-4 sm:p-6'}>
      <div
        className="inline-flex w-full flex-wrap gap-1 rounded-lg border border-border/80 bg-muted/70 p-1"
        role="tablist"
      >
        {(kinds ?? (Object.keys(FIELDS) as FormKind[])).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            onClick={() => setKind(k)}
            className={cn(
              'min-w-28 flex-1 rounded-md border border-transparent px-3 py-1.5 text-[13px] font-medium transition-colors',
              kind === k
                ? 'border-border/70 bg-card font-semibold text-primary'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {TENANT_KIND_LABELS[k]}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Chỉ cần tên là lưu được. Thiếu thông tin thì hồ sơ ghi “Cần bổ sung”; bổ sung đủ trước khi ký hợp đồng.
      </p>
      <div className="grid gap-3.5 sm:grid-cols-2">
        {FIELDS[kind]
          .filter((f) => !(f.key === 'visaExpiry' && visaFree))
          .map((f) => (
            <div key={f.key} className="space-y-1.5">
              {f.type === 'date' ? (
                <DateField
                  id={`t-${f.key}`}
                  label={f.label}
                  value={values[f.key] ?? ''}
                  onValueChange={(next) => setField(f.key, next)}
                />
              ) : (
                <>
                  <Label htmlFor={`t-${f.key}`} className="text-[13px] font-medium">
                    {f.label}
                  </Label>
                  <Input
                    id={`t-${f.key}`}
                    type="text"
                    value={values[f.key] ?? ''}
                    onChange={(e) => setField(f.key, e.target.value)}
                    aria-invalid={fe[f.key] ? true : undefined}
                  />
                </>
              )}
              {f.key === 'phone' && values.phone && !fe.phone && (
                <p className="text-xs text-muted-foreground">
                  {normalizePhone(values.phone)
                    ? `Sẽ lưu: ${formatPhoneDisplay(normalizePhone(values.phone))}`
                    : 'Số điện thoại chưa hợp lệ'}
                </p>
              )}
              {fe[f.key] && (
                <p role="alert" className="text-xs text-destructive">
                  {fe[f.key]}
                </p>
              )}
            </div>
          ))}
        <div className="space-y-1.5">
          <Label htmlFor="t-contactChannel" className="text-[13px] font-medium">
            Liên hệ qua
          </Label>
          <Select
            value={values.contactChannel || NO_CHANNEL}
            onValueChange={(v) => setField('contactChannel', !v || v === NO_CHANNEL ? '' : v)}
            items={CHANNEL_ITEMS}
          >
            <SelectTrigger id="t-contactChannel" className="h-9 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CHANNEL_ITEMS.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="t-contactHandle" className="text-[13px] font-medium">
            Nick hoặc mã liên hệ
          </Label>
          <Input
            id="t-contactHandle"
            value={values.contactHandle ?? ''}
            onChange={(e) => setField('contactHandle', e.target.value)}
          />
        </div>
      </div>
      {kind === 'foreign' && (
        <label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={visaFree}
            onChange={(e) => setVisaFree(e.target.checked)}
          />
          Miễn thị thực
        </label>
      )}
      {withDocs && (
        <div className="grid gap-3.5 sm:grid-cols-3">
          {docKinds.map((k) => (
            <div key={k} className="space-y-1.5">
              <Label htmlFor={`t-doc-${k}`} className="text-[13px] font-medium">
                Ảnh {TENANT_DOC_KIND_LABELS[k]}
              </Label>
              <Input
                id={`t-doc-${k}`}
                type="file"
                accept="image/*"
                onChange={(e) => setDocFiles((f) => ({ ...f, [k]: e.target.files?.[0] }))}
              />
            </div>
          ))}
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="t-note" className="text-[13px] font-medium">
          Ghi chú
        </Label>
        <Input id="t-note" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end pt-1">
        <Button onClick={submit} disabled={pending}>
          {editingId ? 'Lưu' : 'Tạo khách'}
        </Button>
      </div>
    </div>
  )
}
