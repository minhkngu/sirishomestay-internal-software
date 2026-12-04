'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { moveAssetsAction, replaceAssetAction, setAssetStatusAction } from '../server/assets/actions'
import { stockMoveAction } from '../server/stock/actions'
import type { AssetRow } from './asset-table'
import type { TreeFacility } from './location-types'
import type { StockRow } from './stock-table'

export type InventoryTarget =
  | { kind: 'asset'; asset: AssetRow }
  | { kind: 'stock'; stock: StockRow }

export type ReplacementCandidate = {
  id: string
  code: string
  name: string
  brand: string
  model: string
}

type Purpose = 'move' | 'dispose' | 'replace' | 'receive'

export function InventoryUpdateDialog({
  target,
  facilities,
  candidates = [],
  open,
  onOpenChange,
}: {
  target: InventoryTarget | null
  facilities: TreeFacility[]
  candidates?: ReplacementCandidate[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && target && (
        <InventoryUpdateBody
          target={target}
          facilities={facilities}
          candidates={candidates}
          onClose={() => onOpenChange(false)}
        />
      )}
    </Dialog>
  )
}

function InventoryUpdateBody({
  target,
  facilities,
  candidates,
  onClose,
}: {
  target: InventoryTarget
  facilities: TreeFacility[]
  candidates: ReplacementCandidate[]
  onClose: () => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const isAsset = target.kind === 'asset'
  const facilityId = isAsset ? target.asset.facilityId : target.stock.facilityId
  const facility = facilities.find((f) => f.id === facilityId)
  const currentLoc = isAsset
    ? `${target.asset.locationKind}:${target.asset.locationId}`
    : target.stock.locationKind && target.stock.locationId
      ? `${target.stock.locationKind}:${target.stock.locationId}`
      : `warehouse:${facilityId}`

  const purposes: readonly { value: Purpose; label: string }[] = isAsset
    ? target.asset.status === 'disposed'
      ? [
          { value: 'move', label: 'Di chuyển' },
          { value: 'dispose', label: 'Thanh lý' },
        ]
      : [
          { value: 'move', label: 'Di chuyển' },
          { value: 'dispose', label: 'Thanh lý' },
          { value: 'replace', label: 'Thay thế' },
        ]
    : [
        { value: 'move', label: 'Di chuyển' },
        { value: 'dispose', label: 'Thanh lý' },
        { value: 'receive', label: 'Nhập thêm' },
      ]

  const [purpose, setPurpose] = useState<Purpose>('move')
  const [quantity, setQuantity] = useState('1')
  const [destFacId, setDestFacId] = useState(facilityId)
  const [dest, setDest] = useState('')
  const [locNote, setLocNote] = useState('')
  const [newAssetId, setNewAssetId] = useState(candidates[0]?.id ?? '')
  const [oldStatus, setOldStatus] = useState<'broken' | 'disposed'>('broken')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const qty = isAsset ? 1 : Math.floor(Number(quantity) || 0)
  const needsDest = purpose === 'move' || purpose === 'receive'
  const isReplace = isAsset && purpose === 'replace'
  const destFacility = facilities.find((f) => f.id === destFacId)
  const commonAreas = destFacility?.commonLocations ?? []

  const destOptions = destFacility
    ? [
        { value: '', label: '— chọn vị trí chi tiết —' },
        { value: `warehouse:${destFacility.id}`, label: 'Kho' },
        ...commonAreas.map((area) => ({ value: `commonArea:${destFacility.id}:${area}`, label: area })),
        { value: `common:${destFacility.id}`, label: commonAreas.length ? 'Khu chung khác…' : 'Khu chung' },
        ...destFacility.rooms.map((r) => ({ value: `room:${r.id}`, label: `Phòng ${r.code}` })),
        ...(isAsset ? [{ value: `unassigned:${destFacility.id}`, label: 'Chưa xếp' }] : []),
      ]
    : []

  const parseDest = (val: string) => {
    if (val.startsWith('commonArea:')) {
      const rest = val.slice('commonArea:'.length)
      const sep = rest.indexOf(':')
      const id = sep === -1 ? rest : rest.slice(0, sep)
      const area = sep === -1 ? '' : rest.slice(sep + 1)
      return { loc: { kind: 'common' as const, id }, note: area }
    }
    const [kind, id] = val.split(':')
    return {
      loc: { kind: kind as 'room' | 'common' | 'warehouse' | 'unassigned', id },
      note: kind === 'common' ? locNote.trim() : '',
    }
  }

  const isManualCommon = dest.startsWith('common:')
  const canSubmit =
    !pending &&
    qty >= 1 &&
    (!needsDest || Boolean(dest)) &&
    (!isReplace || Boolean(newAssetId))

  const submit = () => {
    setError(null)
    start(async () => {
      if (isAsset) {
        if (purpose === 'dispose') {
          const r = await setAssetStatusAction(target.asset.id, 'disposed')
          if (!r.ok) return void setError(r.error)
          toast.success(`Đã thanh lý ${target.asset.code}`)
        } else if (purpose === 'replace') {
          const r = await replaceAssetAction(target.asset.id, { newAssetId, oldStatus, reason })
          if (!r.ok) return void setError(r.error)
          toast.success(`Đã thay thế ${target.asset.code}`)
        } else {
          const { loc, note } = parseDest(dest)
          const r = await moveAssetsAction([target.asset.id], loc, reason, note)
          if (!r.ok) return void setError(r.error)
          toast.success(`Đã di chuyển ${target.asset.code}`)
        }
      } else {
        const [fromKind, fromId] = currentLoc.split(':')
        const fromLoc = { kind: fromKind as 'room' | 'common' | 'warehouse', id: fromId }
        const mode: 'move' | 'receive' | 'consume' =
          purpose === 'dispose' ? 'consume' : purpose === 'receive' ? 'receive' : 'move'
        const toLoc = needsDest ? parseDest(dest).loc : fromLoc
        const r = await stockMoveAction(
          mode,
          target.stock.itemId,
          fromLoc,
          toLoc as { kind: 'room' | 'common' | 'warehouse'; id: string },
          qty,
          reason,
        )
        if (!r.ok) return void setError(r.error)
        toast.success(
          purpose === 'dispose'
            ? `Đã thanh lý ${qty} ${target.stock.unit} ${target.stock.name}`
            : purpose === 'receive'
              ? `Đã nhập thêm ${qty} ${target.stock.unit} ${target.stock.name}`
              : `Đã di chuyển ${qty} ${target.stock.unit} ${target.stock.name}`,
        )
      }
      onClose()
      router.refresh()
    })
  }

  const subtitle = isAsset
    ? `${target.asset.code} · ${target.asset.name}${facility ? ` (${facility.name})` : ''}`
    : `${target.stock.name} · Hiện có ${target.stock.quantity ?? 0} ${target.stock.unit}${facility ? ` (${facility.name})` : ''}`

  return (
    <DialogContent className="flex w-full flex-col sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Cập nhật kho</DialogTitle>
        <DialogDescription>{subtitle}</DialogDescription>
      </DialogHeader>

      <div className="min-h-[25rem] space-y-3.5">
        <div className="grid gap-1.5">
          <Label>Mục đích</Label>
          <div
            className={cn('grid gap-1 rounded-xl bg-muted p-1', purposes.length === 2 ? 'grid-cols-2' : 'grid-cols-3')}
            role="group"
            aria-label="Mục đích"
          >
            {purposes.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => {
                  setError(null)
                  setPurpose(p.value)
                  if (p.value === 'dispose' || p.value === 'replace') {
                    setDest('')
                    setLocNote('')
                  }
                }}
                className={cn(
                  'h-8 rounded-lg text-xs font-medium transition-colors',
                  purpose === p.value
                    ? 'border border-border/80 bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="inv-qty">Số lượng</Label>
          <Input
            id="inv-qty"
            aria-label="Số lượng"
            type="number"
            min={1}
            max={isAsset ? 1 : undefined}
            disabled={isAsset}
            value={isAsset ? '1' : quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </div>

        {needsDest && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="inv-fac">Toà</Label>
              {isAsset ? (
                <OptionSelect
                  id="inv-fac"
                  ariaLabel="Toà"
                  value={destFacId}
                  onValueChange={(next) => {
                    setDestFacId(next)
                    setDest('')
                    setLocNote('')
                  }}
                  options={facilities.map((f) => ({ value: f.id, label: f.name }))}
                />
              ) : (
                <Input id="inv-fac" aria-label="Toà" disabled value={facility?.name ?? ''} />
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="inv-dest">Vị trí chi tiết</Label>
              <OptionSelect
                id="inv-dest"
                ariaLabel="Vị trí chi tiết"
                value={dest}
                onValueChange={(next) => {
                  setDest(next)
                  if (!next.startsWith('common:')) setLocNote('')
                }}
                options={destOptions}
              />
            </div>
          </div>
        )}

        {needsDest && isManualCommon && (
          <div className="grid gap-1.5">
            <Label htmlFor="inv-loc-note">Ghi chú vị trí</Label>
            <Input
              id="inv-loc-note"
              aria-label="Ghi chú vị trí"
              placeholder="Ví dụ: Tầng 1, Sân thượng, Hầm xe…"
              value={locNote}
              onChange={(e) => setLocNote(e.target.value)}
            />
          </div>
        )}

        {isReplace && (
          <div className="space-y-3">
            <p className="rounded-md bg-muted/60 px-2.5 py-2 text-xs text-muted-foreground">
              {target.asset.name} sẽ được đưa về kho với trạng thái mới; thiết bị thay thế sẽ vào đúng vị trí hiện tại.
            </p>
            <div className="grid gap-1.5">
              <Label htmlFor="inv-rep-new">Thiết bị thay thế (trong kho / chưa xếp cùng cơ sở)</Label>
              {candidates.length === 0 ? (
                <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
                  Không có thiết bị dự phòng nào trong kho hoặc chưa xếp cùng cơ sở.
                </p>
              ) : (
                <OptionSelect
                  id="inv-rep-new"
                  ariaLabel="Thiết bị thay thế"
                  value={newAssetId}
                  onValueChange={setNewAssetId}
                  options={candidates.map((c) => ({
                    value: c.id,
                    label: [c.code, c.name, [c.brand, c.model].filter(Boolean).join(' ')].filter(Boolean).join(' · '),
                  }))}
                />
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="inv-rep-status">Trạng thái tài sản cũ</Label>
              <OptionSelect
                id="inv-rep-status"
                ariaLabel="Trạng thái tài sản cũ"
                value={oldStatus}
                onValueChange={(next) => setOldStatus(next as 'broken' | 'disposed')}
                options={[
                  { value: 'broken', label: 'Hỏng (đưa về kho theo dõi)' },
                  { value: 'disposed', label: 'Đã thanh lý' },
                ]}
              />
            </div>
          </div>
        )}

        <div className="grid gap-1.5">
          <Label htmlFor="inv-reason">Lý do</Label>
          <Input
            id="inv-reason"
            aria-label="Lý do"
            placeholder={
              purpose === 'dispose'
                ? 'Lý do thanh lý (hư hỏng, hết hạn…)'
                : purpose === 'replace'
                  ? 'Lý do thay thế…'
                  : 'Lý do (vd. lắp cho phòng 201)'
            }
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Huỷ
        </Button>
        <Button type="button" disabled={!canSubmit} onClick={submit}>
          {purpose === 'dispose'
            ? 'Xác nhận thanh lý'
            : purpose === 'replace'
              ? 'Xác nhận thay thế'
              : purpose === 'receive'
                ? 'Nhập thêm'
                : 'Xác nhận di chuyển'}
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}
