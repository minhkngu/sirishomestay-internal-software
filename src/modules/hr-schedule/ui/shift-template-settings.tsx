'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { saveShiftTemplateAction } from '../actions'
import { shiftTemplateName, type ShiftTemplateOption } from '../domain/shift-template'

export type ShiftTemplateSetting = ShiftTemplateOption & { active: boolean }

export function ShiftTemplateSettings({ templates, canEdit }: { templates: ShiftTemplateSetting[]; canEdit: boolean }) {
  const router = useRouter()
  const [editing, setEditing] = useState<ShiftTemplateSetting | null>(null)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [automaticName, setAutomaticName] = useState(true)
  const [startTime, setStartTime] = useState('08:00')
  const [endTime, setEndTime] = useState('17:00')
  const [error, setError] = useState('')
  const [pending, transition] = useTransition()
  const displayedName = automaticName ? shiftTemplateName(startTime, endTime) : name
  const begin = (item?: ShiftTemplateSetting) => {
    setEditing(item ?? null)
    setName(item?.name ?? '')
    setAutomaticName(!item || item.name === shiftTemplateName(item.startTime, item.endTime))
    setStartTime(item?.startTime ?? '08:00')
    setEndTime(item?.endTime ?? '17:00')
    setError('')
    setOpen(true)
  }
  const save = () =>
    transition(async () => {
      const result = await saveShiftTemplateAction({
        id: editing?.id,
        name: displayedName,
        startTime,
        endTime,
        active: editing?.active ?? true,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setOpen(false)
      setError('')
      router.refresh()
    })
  const toggle = (item: ShiftTemplateSetting) =>
    transition(async () => {
      const result = await saveShiftTemplateAction({ ...item, active: !item.active })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setError('')
      router.refresh()
    })
  return (
    <section className="rounded-2xl border border-border/70 bg-card p-4 sm:p-5 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Mẫu ca làm việc</h2>
          <p className="text-sm text-muted-foreground">
            Lưu khung giờ để chọn nhanh khi xếp lịch. Đơn giá từng ca được thiết lập trong hồ sơ nhân viên.
          </p>
        </div>
        {canEdit && (
          <Button variant="outline" onClick={() => begin()}>
            Thêm mẫu ca
          </Button>
        )}
      </div>
      {templates.length === 0 ? (
        <p className="py-5 text-sm text-muted-foreground">Chưa có mẫu ca nào.</p>
      ) : (
        <div className="mt-4 overflow-hidden rounded-xl border border-border/60">
          {templates.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-3 py-3 text-sm last:border-0"
            >
              <div>
                <p className="font-medium">{item.name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                  {item.startTime}–{item.endTime}
                  {item.endTime !== '24:00' && item.endTime <= item.startTime && ' (qua đêm)'}
                  {!item.active && ' · Ngừng sử dụng'}
                </p>
              </div>
              {canEdit && (
                <div className="flex gap-2">
                  <Button variant="ghost" size="sm" onClick={() => begin(item)}>
                    Sửa
                  </Button>
                  <Button variant="outline" size="sm" disabled={pending} onClick={() => toggle(item)}>
                    {item.active ? 'Ngừng sử dụng' : 'Sử dụng lại'}
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {!open && error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {open && (
        <FormDialog open title={editing ? 'Sửa mẫu ca' : 'Thêm mẫu ca'} size="sm" onOpenChange={setOpen}>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="template-name">Tên ca</Label>
              <Input
                id="template-name"
                value={displayedName}
                onChange={(event) => {
                  setName(event.target.value)
                  setAutomaticName(false)
                }}
                onBlur={() => {
                  if (!name.trim() && !automaticName) setAutomaticName(true)
                }}
                placeholder="Ví dụ: Ca sáng"
                maxLength={100}
              />
              <p className="text-xs text-muted-foreground">Tên được điền theo giờ và có thể sửa.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="template-start">Giờ bắt đầu</Label>
                <Input
                  id="template-start"
                  value={startTime}
                  onChange={(event) => setStartTime(event.target.value)}
                  placeholder="08:00"
                  maxLength={5}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="template-end">Giờ kết thúc</Label>
                <Input
                  id="template-end"
                  value={endTime}
                  onChange={(event) => setEndTime(event.target.value)}
                  placeholder="17:00"
                  maxLength={5}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Dùng giờ 24 giờ. Giờ kết thúc bằng hoặc trước giờ bắt đầu là ca qua ngày; 24:00 là nửa đêm.
            </p>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button disabled={pending} onClick={save}>
              Lưu mẫu ca
            </Button>
          </div>
        </FormDialog>
      )}
    </section>
  )
}
