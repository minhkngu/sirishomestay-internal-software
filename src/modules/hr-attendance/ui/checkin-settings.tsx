'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { MapPinIcon as MapPin, PlusIcon as Plus } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormDialog } from '@/components/form-dialog'
import { RowActions, RowDeleteButton, RowEditButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { saveCheckinLocationsAction, saveCheckinSettingsAction } from '../server/checkin/actions'
import type { CheckinLocation, CheckinSettings } from '../domain/checkin'
import { CheckinMapPicker } from './checkin-map-picker'

const FIELDS: { key: 'earlyMinutes' | 'lateMinutes' | 'defaultRadiusM'; label: string; hint: string }[] = [
  { key: 'earlyMinutes', label: 'Vào ca sớm nhất (phút)', hint: 'Số phút trước giờ bắt đầu ca được bấm Vào ca' },
  {
    key: 'lateMinutes',
    label: 'Chấm muộn nhất (phút)',
    hint: 'Số phút sau giờ kết thúc ca còn bấm được Vào ca, Ra ca',
  },
  { key: 'defaultRadiusM', label: 'Bán kính mặc định (m)', hint: 'Dùng cho địa điểm không đặt bán kính riêng' },
]

type LocationDraft = {
  id: string | null
  name: string
  lat: string
  lng: string
  radiusM: string
  active: boolean
}

const emptyDraft = (): LocationDraft => ({
  id: null,
  name: '',
  lat: '',
  lng: '',
  radiusM: '',
  active: true,
})

const draftFrom = (loc: CheckinLocation): LocationDraft => ({
  id: loc.id,
  name: loc.name,
  lat: loc.lat.toFixed(6),
  lng: loc.lng.toFixed(6),
  radiusM: loc.radiusM === null ? '' : String(loc.radiusM),
  active: loc.active,
})

/** Cài đặt → Nhân sự: khung giờ, bán kính mặc định và danh sách địa điểm chấm công trên bản đồ. */
export function CheckinSettingsForm({ settings, canEdit }: { settings: CheckinSettings; canEdit: boolean }) {
  const router = useRouter()
  const [values, setValues] = useState({
    earlyMinutes: String(settings.earlyMinutes),
    lateMinutes: String(settings.lateMinutes),
    defaultRadiusM: String(settings.defaultRadiusM),
  })
  const [locations, setLocations] = useState<CheckinLocation[]>(settings.locations)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pending, start] = useTransition()

  const [dialogOpen, setDialogOpen] = useState(false)
  const [draft, setDraft] = useState<LocationDraft>(emptyDraft)
  const [draftError, setDraftError] = useState('')
  const [deleting, setDeleting] = useState<CheckinLocation | null>(null)

  const saveTiming = () =>
    start(async () => {
      setErrors({})
      const result = await saveCheckinSettingsAction({
        earlyMinutes: Number(values.earlyMinutes),
        lateMinutes: Number(values.lateMinutes),
        defaultRadiusM: Number(values.defaultRadiusM),
      })
      if (!result.ok) {
        setErrors(result.fieldErrors ?? { form: result.error })
        return
      }
      toast.success('Đã lưu cài đặt chấm công')
      router.refresh()
    })

  const commitLocations = (next: CheckinLocation[], okMsg: string, onDone?: () => void) =>
    start(async () => {
      setDraftError('')
      const result = await saveCheckinLocationsAction(next)
      if (!result.ok) {
        setDraftError(result.error)
        toast.error(result.error)
        return
      }
      setLocations(next)
      toast.success(okMsg)
      onDone?.()
      router.refresh()
    })

  const openNew = () => {
    setDraft(emptyDraft())
    setDraftError('')
    setDialogOpen(true)
  }

  const openEdit = (loc: CheckinLocation) => {
    setDraft(draftFrom(loc))
    setDraftError('')
    setDialogOpen(true)
  }

  const saveDraft = () => {
    const name = draft.name.trim()
    const latNum = Number(draft.lat)
    const lngNum = Number(draft.lng)
    if (!name) {
      setDraftError('Nhập tên địa điểm')
      return
    }
    if (draft.lat.trim() === '' || draft.lng.trim() === '' || !Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
      setDraftError('Hãy ghim điểm trên bản đồ hoặc nhập đủ Vĩ độ và Kinh độ')
      return
    }
    const radiusNum = draft.radiusM.trim() === '' ? null : Number(draft.radiusM)
    if (radiusNum !== null && (!Number.isInteger(radiusNum) || radiusNum < 20 || radiusNum > 2000)) {
      setDraftError('Bán kính riêng phải từ 20 đến 2000 m')
      return
    }
    const item: CheckinLocation = {
      id: draft.id ?? crypto.randomUUID(),
      name,
      lat: Number(latNum.toFixed(6)),
      lng: Number(lngNum.toFixed(6)),
      radiusM: radiusNum,
      active: draft.active,
    }
    const next = draft.id ? locations.map((l) => (l.id === draft.id ? item : l)) : [...locations, item]
    commitLocations(next, draft.id ? 'Đã cập nhật địa điểm chấm công' : 'Đã thêm địa điểm chấm công', () =>
      setDialogOpen(false),
    )
  }

  const parsedLat = draft.lat.trim() !== '' && Number.isFinite(Number(draft.lat)) ? Number(draft.lat) : null
  const parsedLng = draft.lng.trim() !== '' && Number.isFinite(Number(draft.lng)) ? Number(draft.lng) : null
  const previewRadius =
    draft.radiusM.trim() !== '' && Number.isFinite(Number(draft.radiusM))
      ? Number(draft.radiusM)
      : Number(values.defaultRadiusM) || settings.defaultRadiusM

  return (
    <section className="space-y-4 rounded-2xl border border-border/70 bg-card p-4">
      <div>
        <h2 className="font-semibold">Chấm công theo vị trí</h2>
        <p className="text-sm text-muted-foreground">
          Nhân viên bấm Vào ca, Ra ca trong khung giờ này, tại một trong các địa điểm đang bật trên bản đồ. Giờ được ghi
          thẳng vào bảng công.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {FIELDS.map(({ key, label, hint }) => (
          <div key={key} className="space-y-1.5">
            <Label htmlFor={`checkin-${key}`} className="text-[13px] font-medium">
              {label}
            </Label>
            <Input
              id={`checkin-${key}`}
              type="number"
              inputMode="numeric"
              min={0}
              disabled={!canEdit}
              value={values[key]}
              onChange={(e) => setValues({ ...values, [key]: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">{hint}</p>
            {errors[key] && <p className="text-xs text-destructive">{errors[key]}</p>}
          </div>
        ))}
      </div>
      {errors.form && <p className="text-sm text-destructive">{errors.form}</p>}
      {canEdit && (
        <div className="flex justify-end">
          <Button disabled={pending} onClick={saveTiming}>
            Lưu
          </Button>
        </div>
      )}

      <div className="space-y-3 border-t border-border/60 pt-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Địa điểm chấm công trên bản đồ</h3>
            <p className="text-xs text-muted-foreground">
              Ghim bất kỳ địa điểm nào trên bản đồ (văn phòng, chi nhánh, công trình…) độc lập với danh sách cơ sở.
            </p>
          </div>
          {canEdit && (
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={openNew}>
              <Plus className="mr-1.5 size-4" />
              Thêm địa điểm trên bản đồ
            </Button>
          )}
        </div>

        {locations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 p-5 text-center text-xs text-muted-foreground">
            Chưa có địa điểm chấm công nào. Bấm &ldquo;Thêm địa điểm trên bản đồ&rdquo; để ghim vị trí đầu tiên.
          </div>
        ) : (
          <ul className="divide-y divide-border/60 rounded-xl border border-border/70 bg-background/40">
            {locations.map((loc) => (
              <li key={loc.id} className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
                <div className="flex min-w-0 items-start gap-2.5">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-foreground">{loc.name}</span>
                      <span
                        className={
                          loc.active
                            ? 'inline-flex items-center whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 h-5.5 px-2 text-xs leading-none font-medium text-emerald-700'
                            : 'inline-flex items-center whitespace-nowrap rounded-full border border-border/80 bg-muted/60 h-5.5 px-2 text-xs leading-none font-medium text-muted-foreground'
                        }
                      >
                        {loc.active ? 'Đang bật' : 'Đã tắt'}
                      </span>
                    </div>
                    <p className="text-xs tabular-nums text-muted-foreground">
                      {loc.lat.toFixed(6)}, {loc.lng.toFixed(6)} · Bán kính{' '}
                      {loc.radiusM !== null
                        ? `${loc.radiusM} m`
                        : `mặc định (${Number(values.defaultRadiusM) || settings.defaultRadiusM} m)`}
                    </p>
                  </div>
                </div>
                {canEdit && (
                  <RowActions share={false}>
                    <RowEditButton label={`Sửa ${loc.name}`} disabled={pending} onClick={() => openEdit(loc)} />
                    <RowDeleteButton label={`Xoá ${loc.name}`} disabled={pending} onClick={() => setDeleting(loc)} />
                  </RowActions>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={draft.id ? 'Sửa địa điểm chấm công' : 'Thêm địa điểm chấm công trên bản đồ'}
        description="Tìm địa chỉ, dán link Google Maps hoặc bấm trực tiếp lên bản đồ để ghim vị trí chấm công."
        size="md"
      >
        <div className="space-y-3">
          {dialogOpen && (
            <CheckinMapPicker
              key={draft.id ?? 'new'}
              lat={parsedLat}
              lng={parsedLng}
              radiusM={previewRadius}
              onPick={(nextLat, nextLng) =>
                setDraft((d) => ({ ...d, lat: nextLat.toFixed(6), lng: nextLng.toFixed(6) }))
              }
              onSuggestName={(suggested) => setDraft((d) => (d.name.trim() ? d : { ...d, name: suggested }))}
            />
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="loc-name">Tên địa điểm</Label>
              <Input
                id="loc-name"
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                placeholder="Ví dụ: Văn phòng Bình Thạnh"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="loc-radius">Bán kính riêng (m)</Label>
              <Input
                id="loc-radius"
                inputMode="numeric"
                value={draft.radiusM}
                onChange={(e) => setDraft((d) => ({ ...d, radiusM: e.target.value }))}
                placeholder={`Mặc định (${Number(values.defaultRadiusM) || settings.defaultRadiusM} m)`}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="loc-lat">Vĩ độ</Label>
              <Input
                id="loc-lat"
                inputMode="decimal"
                value={draft.lat}
                onChange={(e) => setDraft((d) => ({ ...d, lat: e.target.value }))}
                placeholder="10.776889"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="loc-lng">Kinh độ</Label>
              <Input
                id="loc-lng"
                inputMode="decimal"
                value={draft.lng}
                onChange={(e) => setDraft((d) => ({ ...d, lng: e.target.value }))}
                placeholder="106.700806"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox
              checked={draft.active}
              onCheckedChange={(checked) => setDraft((d) => ({ ...d, active: checked }))}
            />
            <span>Bật địa điểm này cho nhân viên chấm công</span>
          </label>

          {draftError && (
            <p role="alert" className="text-sm text-destructive">
              {draftError}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-border/60 pt-3">
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              Đóng
            </Button>
            <Button type="button" disabled={pending} onClick={saveDraft}>
              Lưu địa điểm
            </Button>
          </div>
        </div>
      </FormDialog>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Xoá địa điểm ${deleting?.name ?? ''}?`}
        description="Nhân viên sẽ không chấm công được tại vị trí này nữa."
        confirmLabel="Xoá"
        destructive
        onConfirm={() => {
          if (!deleting) return
          const next = locations.filter((l) => l.id !== deleting.id)
          commitLocations(next, 'Đã xoá địa điểm chấm công', () => setDeleting(null))
        }}
      />
    </section>
  )
}
