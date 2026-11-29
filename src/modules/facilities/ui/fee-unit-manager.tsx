'use client'

import { useState } from 'react'
import { Pencil, Ruler, X } from 'lucide-react'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Msg, useRun } from '@/components/use-run'
import { createFeeUnitAction, deleteFeeUnitAction, updateFeeUnitAction } from '../server/fees/actions'

type Unit = { id: string; name: string }

/** Nút "Đơn vị tính" mở popup quản lý: thêm, đổi tên, xoá. Đơn vị đang được loại phí dùng thì không xoá được. */
export function FeeUnitManager({ units, usage }: { units: Unit[]; usage: Record<string, number> }) {
  const [open, setOpen] = useState(false)
  const addRun = useRun()
  const editRun = useRun()
  const deleteRun = useRun()
  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [deleting, setDeleting] = useState<Unit | null>(null)

  return (
    <>
      <Button type="button" variant="outline" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Ruler className="size-4" />
        Đơn vị tính ({units.length})
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="Đơn vị tính"
        description="Dùng cho các loại phí. Đơn vị đang được dùng thì không xoá được."
        size="md"
      >
        <div className="space-y-4">
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (newName.trim() === '') return
              addRun.run(async () => {
                const r = await createFeeUnitAction({ name: newName })
                if (r.ok) setNewName('')
                return r
              }, 'Đã thêm đơn vị')
            }}
          >
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label htmlFor="unit-new">Thêm đơn vị mới</Label>
              <Input
                id="unit-new"
                placeholder="Ví dụ: kWh, m³, người, tháng"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={addRun.pending || newName.trim() === ''}>
              Thêm
            </Button>
          </form>
          <Msg error={addRun.error} ok={addRun.ok} />

          {units.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border/80 px-4 py-6 text-center text-sm text-muted-foreground">
              Chưa có đơn vị tính. Thêm đơn vị trước khi tạo loại phí.
            </p>
          ) : (
            <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/70">
              {units.map((u) => {
                const used = usage[u.id] ?? 0
                const editing = editingId === u.id
                return (
                  <li key={u.id} className="flex items-center gap-2 px-3 py-2">
                    {editing ? (
                      <form
                        className="flex min-w-0 flex-1 items-center gap-2"
                        onSubmit={(e) => {
                          e.preventDefault()
                          editRun.run(async () => {
                            const r = await updateFeeUnitAction(u.id, { name: renameValue })
                            if (r.ok) setEditingId(null)
                            return r
                          }, 'Đã đổi tên đơn vị')
                        }}
                      >
                        <Input
                          autoFocus
                          aria-label={`Tên mới của đơn vị ${u.name}`}
                          className="h-8"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setEditingId(null))}
                        />
                        <Button type="submit" size="sm" disabled={editRun.pending || renameValue.trim() === ''}>
                          Lưu
                        </Button>
                        <Button type="button" size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                          Huỷ
                        </Button>
                      </form>
                    ) : (
                      <>
                        <span className="min-w-0 flex-1 truncate font-medium">{u.name}</span>
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {used > 0 ? `${used} loại phí` : 'Chưa dùng'}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Sửa đơn vị ${u.name}`}
                          title="Đổi tên"
                          onClick={() => {
                            setEditingId(u.id)
                            setRenameValue(u.name)
                          }}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Xoá đơn vị ${u.name}`}
                          title={used > 0 ? `Đang dùng ở ${used} loại phí, không xoá được` : 'Xoá'}
                          disabled={used > 0 || deleteRun.pending}
                          className="hover:text-destructive"
                          onClick={() => setDeleting(u)}
                        >
                          <X className="size-4" />
                        </Button>
                      </>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
          <Msg error={editRun.error ?? deleteRun.error} ok={deleteRun.ok ?? editRun.ok} />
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
    </>
  )
}
