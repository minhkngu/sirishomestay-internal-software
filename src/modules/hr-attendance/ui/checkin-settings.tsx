'use client'

import { useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { saveCheckinSettingsAction } from '../server/checkin/actions'
import type { CheckinSettings } from '../domain/checkin'

const FIELDS: { key: keyof CheckinSettings; label: string; hint: string }[] = [
  { key: 'earlyMinutes', label: 'Vào ca sớm nhất (phút)', hint: 'Số phút trước giờ bắt đầu ca được bấm Vào ca' },
  {
    key: 'lateMinutes',
    label: 'Chấm muộn nhất (phút)',
    hint: 'Số phút sau giờ kết thúc ca còn bấm được Vào ca, Ra ca',
  },
  { key: 'defaultRadiusM', label: 'Bán kính mặc định (m)', hint: 'Dùng cho cơ sở không đặt bán kính riêng' },
]

/** Cài đặt → Nhân sự: khung giờ và bán kính chấm công theo vị trí. */
export function CheckinSettingsForm({
  settings,
  canEdit,
  children,
}: {
  settings: CheckinSettings
  canEdit: boolean
  children?: ReactNode
}) {
  const router = useRouter()
  const [values, setValues] = useState<Record<keyof CheckinSettings, string>>({
    earlyMinutes: String(settings.earlyMinutes),
    lateMinutes: String(settings.lateMinutes),
    defaultRadiusM: String(settings.defaultRadiusM),
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pending, start] = useTransition()
  const save = () =>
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
  return (
    <section className="rounded-2xl border border-border/70 bg-card p-4">
      <h2 className="font-semibold">Chấm công theo vị trí</h2>
      <p className="text-sm text-muted-foreground">
        Nhân viên bấm Vào ca, Ra ca trong khung giờ này, tại cơ sở đã cài vị trí. Giờ được ghi thẳng vào bảng công.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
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
      {errors.form && <p className="mt-2 text-sm text-destructive">{errors.form}</p>}
      {canEdit && (
        <div className="mt-3 flex justify-end">
          <Button disabled={pending} onClick={save}>
            Lưu
          </Button>
        </div>
      )}
      {children && <div className="mt-4 border-t border-border/60 pt-4">{children}</div>}
    </section>
  )
}
