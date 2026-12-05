'use client'

import { useState } from 'react'
import { useTableFilter } from '@/components/list/table-filter'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Msg, useRun } from '@/components/use-run'
import type { CashCategoryDirection } from '../../domain/constants'
import { createCashCategoryAction, updateCashCategoryAction } from '../../server/cash-fund/actions'
import type { CashCategoryRow } from '../../server/cash-fund/service'

function DirectionSection({
  direction,
  title,
  placeholder,
  rows,
}: {
  direction: CashCategoryDirection
  title: string
  placeholder: string
  rows: CashCategoryRow[]
}) {
  const { pending, error, ok, run } = useRun()
  const [names, setNames] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.id, r.name])))
  const [newName, setNewName] = useState('')

  const { filtered, controls } = useTableFilter(rows, [
    { id: 'name', label: 'Tên nội dung', value: (row) => row.name },
    { id: 'status', label: 'Trạng thái', value: (row) => (row.isActive ? 'Đang dùng' : 'Ngừng dùng') },
  ])
  return (
    <div className="space-y-3 rounded-2xl border border-border/80 bg-card p-4">
      <h3 className="text-sm font-semibold">{title}</h3>

      {controls}
      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-border/70">
          <table className="w-full text-[13px]">
            <thead className="border-b border-border/70 text-left">
              <tr>
                <th className="px-3 py-2 font-medium text-muted-foreground">Tên nội dung</th>
                <th className="px-3 py-2 font-medium text-muted-foreground">Trạng thái</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id} className="border-t">
                  <td className="p-2">
                    <Input
                      aria-label={`Tên nội dung ${c.name}`}
                      value={names[c.id] ?? c.name}
                      onChange={(e) => setNames({ ...names, [c.id]: e.target.value })}
                    />
                  </td>
                  <td className="p-2 whitespace-nowrap text-muted-foreground">
                    {c.isActive ? 'Đang dùng' : 'Ngừng dùng'}
                  </td>
                  <td className="space-x-2 whitespace-nowrap p-2 text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onClick={() =>
                        run(() => updateCashCategoryAction(c.id, { name: names[c.id] ?? c.name }), 'Đã lưu')
                      }
                    >
                      Lưu
                    </Button>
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
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          aria-label={`Thêm ${title.toLowerCase()}`}
          placeholder={placeholder}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <Button
          disabled={pending}
          onClick={() =>
            run(async () => {
              const r = await createCashCategoryAction({ direction, name: newName })
              if (r.ok) setNewName('')
              return r
            }, 'Đã thêm')
          }
        >
          Thêm
        </Button>
      </div>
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
