'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { commonAreaOptions, parseLocationValue } from '@/domain/location-areas'
import { moveAssetsAction } from '../server/assets/actions'
import type { TreeFacility } from './location-types'
import { OptionSelect } from '@/components/option-select'

/** Chọn nơi đến (cùng cơ sở với các món đang chọn) + lý do → chuyển. */
export function MoveDialog({
  facility,
  count,
  assetIds,
  onDone,
  onCancel,
}: {
  facility: TreeFacility
  count: number
  assetIds: string[]
  onDone: () => void
  onCancel: () => void
}) {
  const [pending, start] = useTransition()
  const [dest, setDest] = useState('')
  const [reason, setReason] = useState('')
  const [locationNote, setLocationNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  function submit() {
    const { kind, id, area } = parseLocationValue(dest)
    setError(null)
    start(async () => {
      const to = { kind: kind as 'room' | 'common' | 'warehouse', id }
      const r = await moveAssetsAction(assetIds, to, reason, area || locationNote)
      if (!r.ok) setError(r.error)
      else onDone()
    })
  }

  return (
    <div
      role="dialog"
      aria-label="Chuyển tài sản"
      className="fixed inset-x-0 bottom-0 z-50 space-y-3 rounded-t-xl border border-border/80 bg-background p-4 md:inset-auto md:bottom-6 md:right-6 md:w-96 md:rounded-xl"
    >
      <h2 className="font-medium">Chuyển {count} tài sản</h2>
      <OptionSelect
        ariaLabel="Nơi đến"
        value={dest}
        onValueChange={setDest}
        options={[
          { value: '', label: '— chọn nơi đến —' },
          { value: `warehouse:${facility.id}`, label: 'Kho' },
          ...commonAreaOptions(facility.id, facility.commonLocations),
          ...facility.rooms.map((r) => ({ value: `room:${r.id}`, label: `Phòng ${r.code}` })),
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
