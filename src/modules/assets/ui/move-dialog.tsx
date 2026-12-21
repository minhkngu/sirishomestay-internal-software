'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { commonAreaOptions, parseLocationValue } from '@/domain/location-areas'
import { moveAssetsAction } from '../server/assets/actions'
import { stockMoveAction } from '../server/stock/actions'
import type { StockRow } from './stock-table'
import type { TreeFacility } from './location-types'
import { OptionSelect } from '@/components/option-select'

/**
 * Chọn toà đến, nơi đến trong toà đó + lý do → chuyển. Các món đang chọn có thể thuộc nhiều toà khác nhau.
 * Tài sản chuyển từng chiếc; vật tư chuyển toàn bộ số đang có ở dòng đã chọn (muốn chuyển một phần thì dùng "Cập nhật kho").
 */
export function MoveDialog({
  facilities,
  defaultFacilityId,
  assetIds,
  stockRows = [],
  onDone,
  onCancel,
}: {
  facilities: TreeFacility[]
  /** Toà chung của các món đang chọn; rỗng khi các món thuộc nhiều toà (bắt chọn toà đến). */
  defaultFacilityId: string
  assetIds: string[]
  stockRows?: StockRow[]
  onDone: () => void
  onCancel: () => void
}) {
  const [pending, start] = useTransition()
  const [facilityId, setFacilityId] = useState(defaultFacilityId)
  const [dest, setDest] = useState('')
  const [reason, setReason] = useState('')
  const [locationNote, setLocationNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  const facility = facilities.find((f) => f.id === facilityId)

  function submit() {
    const { kind, id, area } = parseLocationValue(dest)
    setError(null)
    start(async () => {
      const to = { kind: kind as 'room' | 'common' | 'warehouse', id }
      if (assetIds.length > 0) {
        const r = await moveAssetsAction(assetIds, to, reason, area || locationNote)
        if (!r.ok) return setError(r.error)
      }
      // Từng dòng vật tư một: dòng nào lỗi thì dừng và báo tên, các dòng trước đó đã chuyển xong.
      for (const s of stockRows) {
        const r = await stockMoveAction(
          'move',
          s.itemId,
          { kind: s.locationKind as 'room' | 'common' | 'warehouse', id: s.locationId ?? '' },
          to,
          s.quantity ?? 0,
          reason,
        )
        if (!r.ok) return setError(`${s.name}: ${r.error}`)
      }
      onDone()
    })
  }

  return (
    <div
      role="dialog"
      aria-label="Chuyển tài sản, vật tư"
      className="fixed inset-x-0 bottom-0 z-50 space-y-3 rounded-t-xl border border-border/80 bg-background p-4 md:inset-auto md:bottom-6 md:right-6 md:w-96 md:rounded-xl"
    >
      <h2 className="font-medium">Chuyển {assetIds.length + stockRows.length} mục</h2>
      {stockRows.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Vật tư được chuyển toàn bộ số lượng đang có ở dòng đã chọn ({stockRows.length} dòng).
        </p>
      )}
      <OptionSelect
        ariaLabel="Toà đến"
        value={facilityId}
        onValueChange={(next) => {
          setFacilityId(next)
          setDest('')
          setLocationNote('')
        }}
        options={[{ value: '', label: '— chọn toà đến —' }, ...facilities.map((f) => ({ value: f.id, label: f.name }))]}
      />
      <OptionSelect
        ariaLabel="Nơi đến"
        value={dest}
        onValueChange={setDest}
        options={[
          { value: '', label: '— chọn nơi đến —' },
          ...(facility
            ? [
                { value: `warehouse:${facility.id}`, label: 'Kho' },
                ...commonAreaOptions(facility.id, facility.commonLocations),
                ...facility.rooms.map((r) => ({ value: `room:${r.id}`, label: `Phòng ${r.code}` })),
              ]
            : []),
        ]}
      />
      {dest.startsWith('common:') && (
        <Input
          aria-label="Vị trí chi tiết"
          placeholder="Vị trí chi tiết (vd. Hầm xe)"
          value={locationNote}
          onChange={(e) => setLocationNote(e.target.value)}
        />
      )}
      <Input
        aria-label="Lý do"
        placeholder="Lý do (vd. lắp cho khách mới)"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button disabled={pending || !dest} onClick={submit}>
          Chuyển
        </Button>
        <Button variant="outline" onClick={onCancel}>
          Huỷ
        </Button>
      </div>
    </div>
  )
}
