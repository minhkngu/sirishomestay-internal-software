'use client'

import { useState } from 'react'
import { Pencil, Plus, X } from 'lucide-react'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Msg, useRun } from '@/components/use-run'
import { createFeeUnitAction, deleteFeeUnitAction, updateFeeUnitAction } from '../server/fees/actions'

type Unit = { id: string; name: string }

/** Khối "Đơn vị tính": mỗi đơn vị một chip kèm số loại phí đang dùng; đơn vị đang dùng không xoá được nên nút xoá bị khoá. */
export function FeeUnitManager({ units, usage }: { units: Unit[]; usage: Record<string, number> }) {
  const addRun = useRun()
  const editRun = useRun()
  const deleteRun = useRun()
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [editing, setEditing] = useState<Unit | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [deleting, setDeleting] = useState<Unit | null>(null)

  return (
    <section
      aria-label="Đơn vị tính"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-border/70 bg-card px-4 py-3"
    >
      <h3 className="w-full text-[13px] font-semibold sm:w-auto">Đơn vị tính</h3>
      {units.length === 0 ? (
        <span className="text-sm text-muted-foreground">Chưa có đơn vị. Thêm đơn vị trước khi tạo loại phí.</span>
      ) : (
        <ul className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto sm:flex-1">
          {units.map((u) => {
            const used = usage[u.id] ?? 0
            return (
              <li
                key={u.id}
                className="inline-flex items-center gap-1 rounded-lg border border-border/70 py-0.5 pl-2.5 pr-0.5 text-sm"
              >
                <span className="font-medium">{u.name}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{used}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Sửa đơn vị ${u.name}`}
                  title="Đổi tên"
                  onClick={() => {
                    setEditing(u)
                    setRenameValue(u.name)
                  }}
                >
                  <Pencil className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Xoá đơn vị ${u.name}`}
                  title={used > 0 ? `Đang dùng ở ${used} loại phí, không xoá được` : 'Xoá'}
                  disabled={used > 0 || deleteRun.pending}
                  className="hover:text-destructive"
                  onClick={() => setDeleting(u)}
                >
                  <X className="size-3.5" />
                </Button>
              </li>
            )
          })}
        </ul>
      )}
      <Button type="button" variant="outline" size="sm" aria-haspopup="dialog" onClick={() => setAdding(true)}>
        <Plus className="size-3.5" />
        Thêm đơn vị
      </Button>
      <Msg error={deleteRun.error} ok={deleteRun.ok ?? addRun.ok ?? editRun.ok} />

      <FormDialog
        open={adding}
        onOpenChange={(o) => {
          setAdding(o)
          if (!o) setNewName('')
        }}
        title="Thêm đơn vị tính"
        size="sm"
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="unit-new">Tên đơn vị</Label>
            <Input
              id="unit-new"
              autoFocus
              placeholder="Ví dụ: kWh, m³, người, tháng"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </div>
          <Msg error={addRun.error} ok={null} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAdding(false)}>
              Huỷ
            </Button>
            <Button
              type="button"
              disabled={addRun.pending || newName.trim() === ''}
              onClick={() =>
                addRun.run(async () => {
                  const r = await createFeeUnitAction({ name: newName })
                  if (r.ok) {
                    setNewName('')
                    setAdding(false)
                  }
                  return r
                }, 'Đã thêm đơn vị')
              }
            >
              Lưu đơn vị
            </Button>
          </div>
        </div>
      </FormDialog>

      <FormDialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)} title="Đổi tên đơn vị tính" size="sm">
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="unit-rename">Tên đơn vị</Label>
            <Input id="unit-rename" autoFocus value={renameValue} onChange={(e) => setRenameValue(e.target.value)} />
          </div>
          <Msg error={editRun.error} ok={null} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>
              Huỷ
            </Button>
            <Button
              type="button"
              disabled={editRun.pending || renameValue.trim() === ''}
              onClick={() =>
                editRun.run(async () => {
                  const r = await updateFeeUnitAction(editing!.id, { name: renameValue })
                  if (r.ok) setEditing(null)
                  return r
                }, 'Đã đổi tên đơn vị')
              }
            >
              Lưu
            </Button>
          </div>
        </div>
      </FormDialog>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Xoá đơn vị ${deleting?.name ?? ''}?`}
        description="Không thể hoàn tác."
        confirmLabel="Xoá"
        destructive
        onConfirm={() => deleting && deleteRun.run(() => deleteFeeUnitAction(deleting.id), 'Đã xoá đơn vị')}
      />
    </section>
  )
}
