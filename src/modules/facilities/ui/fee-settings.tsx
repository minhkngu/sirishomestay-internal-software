'use client'

import { useState } from 'react'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { FeeTypeCard } from './fee-type-card'
import { FeeTypeForm } from './fee-type-form'
import { FeeUnitManager } from './fee-unit-manager'
import { Msg, useRun } from '@/components/use-run'
import { createFeeTypeAction, deleteFeeTypeAction, restoreFeeTypeAction } from '../server/fees/actions'

type FacilityOption = { id: string; name: string }
type UnitOption = { id: string; name: string }
type FeeRow = {
  id: string
  name: string
  unitId: string
  defaultPrice: number
  billing: string
  quantityFrom: string
  isActive: boolean
}

type Props = {
  facilities: FacilityOption[]
  units: UnitOption[]
  feeTypes: FeeRow[]
  prices: Record<string, Record<string, number>>
  defaults: Record<string, string[]>
}

export function FeeSettings({ facilities, units, feeTypes, prices, defaults }: Props) {
  const createRun = useRun()
  const archiveRun = useRun()
  const deleteRun = useRun()
  const [adding, setAdding] = useState(false)
  const [deleting, setDeleting] = useState<FeeRow | null>(null)
  const unitNameById = new Map(units.map((u) => [u.id, u.name]))
  const usage: Record<string, number> = {}
  for (const f of feeTypes) usage[f.unitId] = (usage[f.unitId] ?? 0) + 1
  const active = feeTypes.filter((f) => f.isActive)
  const archived = feeTypes.filter((f) => !f.isActive)

  return (
    <div className="space-y-4">
      <FeeUnitManager units={units} usage={usage} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Loại phí dịch vụ</h2>
        <Button type="button" variant="outline" aria-haspopup="dialog" onClick={() => setAdding(true)}>
          + Thêm loại phí
        </Button>
      </div>
      <Msg error={null} ok={createRun.ok} />
      <FormDialog open={adding} onOpenChange={setAdding} title="Thêm loại phí" size="md">
        <FeeTypeForm
          units={units}
          allowNewUnit
          pending={createRun.pending}
          error={createRun.error}
          submitLabel="Tạo loại phí"
          onCancel={() => setAdding(false)}
          onSubmit={(values) =>
            createRun.run(async () => {
              const result = await createFeeTypeAction(values)
              if (result.ok) setAdding(false)
              return result
            }, 'Đã thêm loại phí')
          }
        />
      </FormDialog>

      <div className="space-y-3">
        {active.map((fee) => (
          <FeeTypeCard
            key={fee.id}
            fee={fee}
            unitName={unitNameById.get(fee.unitId) ?? ''}
            units={units}
            facilities={facilities}
            defaultFacilityIds={facilities.filter((f) => defaults[f.id]?.includes(fee.id)).map((f) => f.id)}
            prices={prices[fee.id] ?? {}}
          />
        ))}
      </div>

      {archived.length > 0 && (
        <details className="rounded-md border bg-card p-3">
          <summary className="cursor-pointer text-sm font-medium">Đã lưu trữ ({archived.length})</summary>
          <div className="space-y-2 pt-3">
            {archived.map((fee) => (
              <div key={fee.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm">
                  {fee.name} <span className="text-muted-foreground">({unitNameById.get(fee.unitId) ?? '—'})</span>
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={archiveRun.pending}
                    onClick={() => archiveRun.run(() => restoreFeeTypeAction(fee.id), 'Đã khôi phục')}
                  >
                    Khôi phục
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={deleteRun.pending}
                    aria-label={`Xoá phí ${fee.name}`}
                    onClick={() => setDeleting(fee)}
                  >
                    Xoá
                  </Button>
                </div>
              </div>
            ))}
            <Msg error={archiveRun.error ?? deleteRun.error} ok={archiveRun.ok ?? deleteRun.ok} />
          </div>
        </details>
      )}

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Xoá hẳn phí ${deleting?.name ?? ''}?`}
        description="Không thể hoàn tác. Phí đang dùng trong hợp đồng còn hiệu lực thì chỉ có thể lưu trữ."
        confirmLabel="Xoá"
        destructive
        onConfirm={() => deleting && deleteRun.run(() => deleteFeeTypeAction(deleting.id), 'Đã xoá')}
      />
    </div>
  )
}
