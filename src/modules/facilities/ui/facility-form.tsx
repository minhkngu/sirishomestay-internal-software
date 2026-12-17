'use client'

import { RowRemoveButton } from '@/components/row-actions'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { PlusIcon as Plus } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createFacilityAction, updateFacilityAction } from '../server/facilities/actions'
import { BankAccountFields, emptyBankAccount } from '@/components/bank-account/bank-account-fields'
import type { BankAccount } from '@/domain/types'

export function NewFacilityButton() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const [v, setV] = useState({ code: '', name: '', address: '' })
  const [err, setErr] = useState<string | null>(null)
  const [fe, setFe] = useState<Record<string, string>>({})

  const close = () => {
    setOpen(false)
    setErr(null)
    setFe({})
    setV({ code: '', name: '', address: '' })
  }
  return (
    <>
      <Button data-add onClick={() => setOpen(true)}>
        Thêm cơ sở
      </Button>
      <FormDialog
        open={open}
        onOpenChange={(o) => {
          if (!o) close()
        }}
        title="Thêm cơ sở"
        size="sm"
      >
        <div className="space-y-3.5">
          {(['code', 'name', 'address'] as const).map((k) => (
            <div key={k} className="space-y-1.5">
              <Label htmlFor={`f-${k}`} className="text-[13px] font-medium">
                {{ code: 'Mã cơ sở', name: 'Tên cơ sở', address: 'Địa chỉ' }[k]}
              </Label>
              <Input id={`f-${k}`} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
              {fe[k] && <p className="text-xs text-destructive">{fe[k]}</p>}
            </div>
          ))}
          {err && <p className="text-sm text-destructive">{err}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={close}>
              Huỷ
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                start(async () => {
                  setErr(null)
                  setFe({})
                  const r = await createFacilityAction(v)
                  if (!r.ok) {
                    setErr(r.error)
                    setFe(r.fieldErrors ?? {})
                    return
                  }
                  close()
                  router.refresh()
                })
              }
            >
              Lưu
            </Button>
          </div>
        </div>
      </FormDialog>
    </>
  )
}

export function FacilityBankAccount({ id, account }: { id: string; account: BankAccount | null }) {
  const router = useRouter()
  const [enabled, setEnabled] = useState(account !== null)
  const [value, setValue] = useState(account ?? emptyBankAccount)
  const [pending, start] = useTransition()
  const [message, setMessage] = useState<string | null>(null)
  return (
    <section className="max-w-md space-y-3 rounded-md border bg-card p-4">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Dùng tài khoản riêng
      </label>
      {enabled && <BankAccountFields value={value} onChange={setValue} prefix="facility-bank" />}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      <Button
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await updateFacilityAction(id, { bankAccount: enabled ? value : null })
            setMessage(result.ok ? 'Đã lưu tài khoản' : result.error)
            if (result.ok) router.refresh()
          })
        }
      >
        Lưu tài khoản
      </Button>
    </section>
  )
}

const LOCATION_SUGGESTIONS = ['Tầng 1', 'Tầng 2', 'Tầng 3', 'Sân thượng', 'Hầm xe', 'Hành lang']

export function FacilityCommonLocations({ id, initial }: { id: string; initial: string[] }) {
  const router = useRouter()
  const [items, setItems] = useState<string[]>(initial)
  const [draft, setDraft] = useState('')
  const [pending, start] = useTransition()

  function save(next: string[]) {
    setItems(next)
    start(async () => {
      const r = await updateFacilityAction(id, { commonLocations: next })
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      toast.success('Đã lưu vị trí cơ sở')
      router.refresh()
    })
  }

  function add(raw: string) {
    const val = raw.trim()
    if (!val) return
    if (items.some((x) => x.toLowerCase() === val.toLowerCase())) {
      setDraft('')
      return
    }
    setDraft('')
    save([...items, val])
  }

  return (
    <section className="space-y-3 rounded-md border bg-card p-4">
      <div>
        <h2 className="text-sm font-medium text-foreground">Vị trí khu chung của cơ sở</h2>
        <p className="text-xs text-muted-foreground">
          Các vị trí ngoài phòng (VD: Tầng 1, Tầng 2, Sân thượng, Hầm xe…) để chọn khi thêm hoặc chuyển tài sản.
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {items.map((loc) => (
          <span
            key={loc}
            className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-muted/50 py-0.5 pl-2.5 pr-1.5 text-xs font-medium text-foreground"
          >
            {loc}
            <RowRemoveButton
              disabled={pending}
              label={`Xoá vị trí ${loc}`}
              onClick={() => save(items.filter((x) => x !== loc))}
              className="rounded-full"
            />
          </span>
        ))}
        {items.length === 0 && (
          <span className="text-xs text-muted-foreground">Chưa có vị trí nào. Thêm hoặc chọn nhanh bên dưới.</span>
        )}
      </div>
      <div className="flex max-w-md gap-2">
        <Input
          aria-label="Tên vị trí mới"
          placeholder="Ví dụ: Tầng 1, Tầng 2, Sân thượng…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add(draft)
            }
          }}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending || !draft.trim()}
          onClick={() => add(draft)}
        >
          <Plus className="size-4" />
          Thêm vị trí
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-muted-foreground">Gợi ý:</span>
        {LOCATION_SUGGESTIONS.filter((s) => !items.some((x) => x.toLowerCase() === s.toLowerCase())).map((s) => (
          <button
            key={s}
            type="button"
            disabled={pending}
            onClick={() => add(s)}
            className="rounded-full border border-dashed border-border/80 px-2 py-0.5 text-xs text-muted-foreground hover:border-primary/50 hover:text-foreground"
          >
            + {s}
          </button>
        ))}
      </div>
    </section>
  )
}
