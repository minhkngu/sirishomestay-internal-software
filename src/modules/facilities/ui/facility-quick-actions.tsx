'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { PauseCircleIcon as Pause, PlayCircleIcon as Play, PlusIcon as Plus } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { BankAccountFields, emptyBankAccount } from '@/components/bank-account/bank-account-fields'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { RowActions, RowDeleteButton, RowEditButton, RowRemoveButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { BankAccount } from '@/domain/types'
import { deleteFacilityAction, setFacilityActiveAction, updateFacilityAction } from '../server/facilities/actions'

type Facility = {
  id: string
  code: string
  name: string
  address: string
  isActive: boolean
  bankAccount?: BankAccount | null
  commonLocations?: string[]
}

const FIELDS = [
  ['code', 'Mã cơ sở'],
  ['name', 'Tên cơ sở'],
  ['address', 'Địa chỉ'],
] as const

const LOCATION_SUGGESTIONS = ['Tầng 1', 'Tầng 2', 'Tầng 3', 'Sân thượng', 'Hầm xe', 'Hành lang']

/** Sửa cơ sở (popup đầy đủ), ngừng/dùng lại và xoá ngay trong danh sách. */
export function FacilityQuickActions({ facility }: { facility: Facility }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const [err, setErr] = useState<string | null>(null)
  const [ask, setAsk] = useState<'stop' | 'delete' | null>(null)
  const [fe, setFe] = useState<Record<string, string>>({})
  const [v, setV] = useState({ code: facility.code, name: facility.name, address: facility.address })
  const [locations, setLocations] = useState<string[]>(facility.commonLocations ?? [])
  const [locDraft, setLocDraft] = useState('')
  const [bankEnabled, setBankEnabled] = useState(Boolean(facility.bankAccount))
  const [bankValue, setBankValue] = useState<BankAccount>(facility.bankAccount ?? emptyBankAccount)

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setErr(null)
      const r = await fn()
      if (!r.ok) {
        setErr(r.error ?? 'Không thực hiện được')
        return
      }
      after?.()
      router.refresh()
    })

  function addLocation(raw: string) {
    const val = raw.trim()
    if (!val) return
    if (!locations.some((x) => x.toLowerCase() === val.toLowerCase())) {
      setLocations((prev) => [...prev, val])
    }
    setLocDraft('')
  }

  return (
    <RowActions className={err && !open ? 'flex-wrap' : undefined}>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`${facility.isActive ? 'Ngừng' : 'Dùng lại'} ${facility.name}`}
        title={facility.isActive ? 'Ngừng sử dụng' : 'Dùng lại'}
        className="text-muted-foreground hover:text-foreground"
        disabled={pending}
        onClick={() => (facility.isActive ? setAsk('stop') : run(() => setFacilityActiveAction(facility.id, true)))}
      >
        {facility.isActive ? <Pause className="size-4" /> : <Play className="size-4" />}
      </Button>
      <RowEditButton
        label={`Sửa ${facility.name}`}
        disabled={pending}
        onClick={() => {
          setV({ code: facility.code, name: facility.name, address: facility.address })
          setLocations(facility.commonLocations ?? [])
          setLocDraft('')
          setBankEnabled(Boolean(facility.bankAccount))
          setBankValue(facility.bankAccount ?? emptyBankAccount)
          setErr(null)
          setFe({})
          setOpen(true)
        }}
      />
      <RowDeleteButton label={`Xoá ${facility.name}`} disabled={pending} onClick={() => setAsk('delete')} />
      <ConfirmDialog
        open={ask === 'stop'}
        onOpenChange={(o) => !o && setAsk(null)}
        title={`Ngừng sử dụng ${facility.name}?`}
        description="Cơ sở sẽ ẩn khỏi các danh sách chọn."
        confirmLabel="Ngừng sử dụng"
        onConfirm={() => run(() => setFacilityActiveAction(facility.id, false))}
      />
      <ConfirmDialog
        open={ask === 'delete'}
        onOpenChange={(o) => !o && setAsk(null)}
        title={`Xoá hẳn ${facility.name}?`}
        destructive
        description="Xoá luôn các phòng, hợp đồng, công tơ, hoá đơn... của cơ sở này (khách thuê được giữ lại). Không thể hoàn tác."
        confirmLabel="Xoá cơ sở"
        onConfirm={() => run(() => deleteFacilityAction(facility.id))}
      />
      {err && !open && (
        <p role="alert" className="basis-full text-right text-xs text-destructive">
          {err}
        </p>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Sửa cơ sở</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {FIELDS.map(([k, label]) => (
                <div key={k} className={k === 'address' ? 'space-y-1 sm:col-span-2' : 'space-y-1'}>
                  <Label htmlFor={`fq-${facility.id}-${k}`}>{label}</Label>
                  <Input
                    id={`fq-${facility.id}-${k}`}
                    value={v[k]}
                    onChange={(e) => setV({ ...v, [k]: e.target.value })}
                  />
                  {fe[k] && <p className="text-sm text-destructive">{fe[k]}</p>}
                </div>
              ))}
            </div>

            <div className="space-y-2 border-t border-border/60 pt-3">
              <div className="space-y-1.5">
                <Label>Vị trí khu chung</Label>
                <p className="text-xs text-muted-foreground">
                  Các vị trí ngoài phòng (VD: Tầng 1, Tầng 2, Sân thượng, Hầm xe…) để chọn khi thêm hoặc chuyển tài sản.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {locations.map((loc) => (
                  <span
                    key={loc}
                    className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-muted/50 py-0.5 pl-2.5 pr-1.5 text-xs font-medium text-foreground"
                  >
                    {loc}
                    <RowRemoveButton
                      label={`Xoá vị trí ${loc}`}
                      onClick={() => setLocations((prev) => prev.filter((x) => x !== loc))}
                      className="rounded-full"
                    />
                  </span>
                ))}
                {locations.length === 0 && (
                  <span className="text-xs text-muted-foreground">
                    Chưa có vị trí nào. Thêm hoặc chọn nhanh bên dưới.
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <Input
                  aria-label="Tên vị trí mới"
                  placeholder="Ví dụ: Tầng 1, Tầng 2, Sân thượng…"
                  value={locDraft}
                  onChange={(e) => setLocDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      addLocation(locDraft)
                    }
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!locDraft.trim()}
                  onClick={() => addLocation(locDraft)}
                >
                  <Plus className="size-4" />
                  Thêm
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Gợi ý:</span>
                {LOCATION_SUGGESTIONS.filter((s) => !locations.some((x) => x.toLowerCase() === s.toLowerCase())).map(
                  (s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => addLocation(s)}
                      className="rounded-full border border-dashed border-border/80 px-2 py-0.5 text-xs text-muted-foreground hover:border-primary/50 hover:text-foreground"
                    >
                      + {s}
                    </button>
                  ),
                )}
              </div>
            </div>

            <div className="space-y-3 border-t border-border/60 pt-3">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={bankEnabled} onChange={(e) => setBankEnabled(e.target.checked)} /> Dùng
                tài khoản ngân hàng riêng
              </label>
              {bankEnabled && (
                <BankAccountFields value={bankValue} onChange={setBankValue} prefix={`facility-bank-${facility.id}`} />
              )}
            </div>

            {err && (
              <p role="alert" className="text-sm text-destructive">
                {err}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Huỷ
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                start(async () => {
                  setErr(null)
                  setFe({})
                  const r = await updateFacilityAction(facility.id, {
                    ...v,
                    commonLocations: locations,
                    bankAccount: bankEnabled ? bankValue : null,
                  })
                  if (!r.ok) {
                    setErr(r.error)
                    setFe(r.fieldErrors ?? {})
                    return
                  }
                  toast.success('Đã lưu thông tin cơ sở')
                  setOpen(false)
                  router.refresh()
                })
              }
            >
              Lưu
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RowActions>
  )
}
