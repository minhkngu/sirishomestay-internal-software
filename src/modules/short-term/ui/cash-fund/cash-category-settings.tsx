'use client'

import { CardLabels } from '@/components/table-cards'
import { useState } from 'react'
import { PlusIcon as Plus } from '@phosphor-icons/react/ssr'
import { FormDialog } from '@/components/form-dialog'
import { RowEditButton } from '@/components/row-actions'
import { useTableFilter } from '@/components/list/table-filter'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Msg, useRun } from '@/components/use-run'
import type { CashCategoryDirection } from '../../domain/constants'
import { createCashCategoryAction, updateCashCategoryAction } from '../../server/cash-fund/actions'
import type { CashCategoryRow } from '../../server/cash-fund/service'

const LINK_HINTS = { incident: 'Gắn với sự cố', purchase: 'Gắn với mua hàng' } as const

function DirectionSection({
  direction,
  title,
  placeholder,
  rows: all,
}: {
  direction: CashCategoryDirection
  title: string
  placeholder: string
  rows: CashCategoryRow[]
}) {
  const rows = all.filter((r) => !r.linkType)
  const fixed = all.filter((r) => r.linkType)
  const { pending, error, ok, run } = useRun()
  const [names, setNames] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.id, r.name])))
  const [newName, setNewName] = useState('')
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  const { filtered, controls } = useTableFilter(rows, [
    { id: 'name', label: 'Tên nội dung', value: (row) => row.name },
    { id: 'status', label: 'Trạng thái', value: (row) => (row.isActive ? 'Đang dùng' : 'Ngừng dùng') },
  ])
  return (
    <div className="space-y-3 rounded-2xl border border-border/80 bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus className="mr-1.5 size-4" /> Thêm
        </Button>
      </div>

      <div className="-ml-3">{controls}</div>
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table data-cards className="w-full text-[13px]">
            <thead className="text-left">
              <tr>
                <th className="py-2 pr-3 font-medium text-muted-foreground">Tên nội dung</th>
                <th className="px-3 py-2 font-medium text-muted-foreground">Trạng thái</th>
                <th className="py-2 pl-3" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => {
                const editing = editingId === c.id
                return (
                  <tr key={c.id} className="border-t">
                    <td data-m="title" className="py-2 pr-3">
                      {editing ? (
                        <Input
                          aria-label={`Tên nội dung ${c.name}`}
                          value={names[c.id] ?? c.name}
                          autoFocus
                          onChange={(e) => setNames({ ...names, [c.id]: e.target.value })}
                        />
                      ) : (
                        <span className={c.isActive ? '' : 'text-muted-foreground'}>{c.name}</span>
                      )}
                    </td>
                    <td data-m="foot" className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                      {c.isActive ? 'Đang dùng' : 'Ngừng dùng'}
                    </td>
                    <td data-m="tools" className="whitespace-nowrap py-2 pl-3">
                      <div className="flex items-center justify-end gap-2">
                        {editing ? (
                          <>
                            <Button
                              size="sm"
                              disabled={pending}
                              onClick={() =>
                                run(async () => {
                                  const r = await updateCashCategoryAction(c.id, { name: names[c.id] ?? c.name })
                                  if (r.ok) setEditingId(null)
                                  return r
                                }, 'Đã lưu')
                              }
                            >
                              Lưu
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={pending}
                              onClick={() => {
                                setNames({ ...names, [c.id]: c.name })
                                setEditingId(null)
                              }}
                            >
                              Huỷ
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={pending}
                              onClick={() =>
                                run(
                                  () => updateCashCategoryAction(c.id, { isActive: !c.isActive }),
                                  c.isActive ? 'Đã ngừng dùng' : 'Đã dùng lại',
                                )
                              }
                            >
                              {c.isActive ? 'Ngừng dùng' : 'Dùng lại'}
                            </Button>
                            <RowEditButton label={`Sửa ${c.name}`} onClick={() => setEditingId(c.id)} />
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <CardLabels />
        </div>
      )}

      {fixed.length > 0 && (
        <div className="space-y-1.5 border-t pt-3">
          <p className="text-xs text-muted-foreground">Mục cố định, gắn với lịch sử nên không sửa được</p>
          <ul className="space-y-1 text-[13px]">
            {fixed.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3">
                <span>{c.name}</span>
                <span className="text-xs text-muted-foreground">{LINK_HINTS[c.linkType!]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <FormDialog title={`Thêm ${title.toLowerCase()}`} open={adding} onOpenChange={setAdding} size="sm">
        <div className="space-y-4">
          <Input
            aria-label={`Thêm ${title.toLowerCase()}`}
            placeholder={placeholder}
            value={newName}
            autoFocus
            onChange={(e) => setNewName(e.target.value)}
          />
          {adding && <Msg error={error} ok={null} />}
          <div className="flex justify-end">
            <Button
              disabled={pending || !newName.trim()}
              onClick={() =>
                run(async () => {
                  const r = await createCashCategoryAction({ direction, name: newName })
                  if (r.ok) {
                    setNewName('')
                    setAdding(false)
                  }
                  return r
                }, 'Đã thêm')
              }
            >
              Thêm
            </Button>
          </div>
        </div>
      </FormDialog>
      <Msg error={error} ok={ok} />
    </div>
  )
}

export function CashCategorySettings({ categories }: { categories: CashCategoryRow[] }) {
  const inRows = categories.filter((c) => c.direction === 'in')
  const outRows = categories.filter((c) => c.direction === 'out')

  return (
    <div className="max-w-2xl space-y-5">
      <p className="text-sm text-muted-foreground">
        Danh mục nội dung thu/chi dùng cho trang Quỹ tiền mặt ngắn hạn. Nội dung ngừng dùng vẫn hiển thị ở các giao dịch
        cũ nhưng không chọn được cho giao dịch mới.
      </p>
      <DirectionSection
        direction="in"
        title="Nội dung thu tiền mặt"
        placeholder="Ví dụ: Tiền phòng, Phụ thu nhận sớm, Tiền cọc..."
        rows={inRows}
      />
      <DirectionSection
        direction="out"
        title="Nội dung chi tiền mặt"
        placeholder="Ví dụ: Hoàn tiền phòng, Mua đồ cho khách..."
        rows={outRows}
      />
    </div>
  )
}
