'use client'

import { CardLabels } from '@/components/table-cards'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { PlusIcon as Plus } from '@phosphor-icons/react/ssr'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormDialog } from '@/components/form-dialog'
import { RowDeleteButton, RowEditButton } from '@/components/row-actions'
import { useTableFilter } from '@/components/list/table-filter'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Msg, useRun } from '@/components/use-run'
import type { AssetGroup } from '@/domain/asset-labels'
import {
  createAssetCategoryAction,
  deleteAssetCategoryAction,
  updateAssetCategoryAction,
} from '../server/categories/actions'

export type AssetCategoryRow = {
  id: string
  name: string
  group: AssetGroup
  codePrefix: string
  sortOrder: number
  isActive: boolean
}

export function CategorySettings({ categories }: { categories: AssetCategoryRow[] }) {
  const router = useRouter()
  const { pending, error, ok, run } = useRun()
  const [drafts, setDrafts] = useState<Record<string, { name: string; codePrefix: string }>>(
    Object.fromEntries(categories.map((c) => [c.id, { name: c.name, codePrefix: c.codePrefix }])),
  )
  const [name, setName] = useState('')
  const [codePrefix, setCodePrefix] = useState('')
  const [isStockOnly, setIsStockOnly] = useState(false)
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<AssetCategoryRow | null>(null)

  const getDraft = (c: AssetCategoryRow) => drafts[c.id] ?? { name: c.name, codePrefix: c.codePrefix }

  const cancelEdit = (c: AssetCategoryRow) => {
    setDrafts({ ...drafts, [c.id]: { name: c.name, codePrefix: c.codePrefix } })
    setEditingId(null)
  }

  const { filtered, controls } = useTableFilter(categories, [
    { id: 'name', label: 'Tên loại', value: (row) => row.name },
    { id: 'code', label: 'Tiền tố', value: (row) => row.codePrefix },
    { id: 'status', label: 'Trạng thái', value: (row) => (row.isActive ? 'Đang dùng' : 'Đã ẩn') },
  ])
  return (
    <div className="max-w-3xl space-y-5">
      <p className="text-sm text-muted-foreground">
        Danh mục loại tài sản cố định dùng khi tạo Mẫu chuẩn, Tài sản, Vật tư và Mua hàng. Loại đã dùng không xoá được,
        chỉ có thể ẩn để không chọn cho mục mới.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {controls}
        <Button className="ml-auto" onClick={() => setAdding(true)}>
          <Plus className="mr-1.5 size-4" /> Thêm loại
        </Button>
      </div>
      {categories.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
          <table data-cards className="w-full text-[13px]">
            <thead className="border-b border-border/70 text-left">
              <tr>
                <th className="px-3 py-2.5 font-medium text-muted-foreground">Tên loại</th>
                <th className="w-32 px-3 py-2.5 font-medium text-muted-foreground">Tiền tố mã</th>
                <th className="w-28 px-3 py-2.5 font-medium text-muted-foreground">Trạng thái</th>
                <th className="w-44 px-3 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => {
                const d = getDraft(c)
                const editing = editingId === c.id
                return (
                  <tr key={c.id} className="border-t border-border/50">
                    <td data-m="title" className="p-2">
                      {editing ? (
                        <Input
                          aria-label={`Tên loại ${c.name}`}
                          value={d.name}
                          autoFocus
                          onChange={(e) => setDrafts({ ...drafts, [c.id]: { ...d, name: e.target.value } })}
                        />
                      ) : (
                        <span className={c.isActive ? 'font-medium' : 'text-muted-foreground'}>{c.name}</span>
                      )}
                    </td>
                    <td data-m="foot" className="p-2">
                      {editing ? (
                        <Input
                          aria-label={`Tiền tố ${c.name}`}
                          placeholder="ML"
                          value={d.codePrefix}
                          onChange={(e) => setDrafts({ ...drafts, [c.id]: { ...d, codePrefix: e.target.value } })}
                        />
                      ) : (
                        <span className="text-muted-foreground">{c.codePrefix || '—'}</span>
                      )}
                    </td>
                    <td data-m="foot" className="p-2 text-muted-foreground">
                      {c.isActive ? 'Đang dùng' : 'Đã ẩn'}
                    </td>
                    <td data-m="tools" className="flex items-center justify-end gap-1.5 whitespace-nowrap p-2">
                      {editing ? (
                        <>
                          <Button
                            size="sm"
                            disabled={pending || !d.name.trim()}
                            onClick={() =>
                              run(async () => {
                                const r = await updateAssetCategoryAction(c.id, {
                                  name: d.name,
                                  codePrefix: d.codePrefix,
                                })
                                if (r.ok) {
                                  setEditingId(null)
                                  router.refresh()
                                }
                                return r
                              })
                            }
                          >
                            Lưu
                          </Button>
                          <Button size="sm" variant="outline" disabled={pending} onClick={() => cancelEdit(c)}>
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
                                async () => {
                                  const r = await updateAssetCategoryAction(c.id, { isActive: !c.isActive })
                                  if (r.ok) router.refresh()
                                  return r
                                },
                                c.isActive ? 'Đã ẩn' : 'Đã bật lại',
                              )
                            }
                          >
                            {c.isActive ? 'Ẩn' : 'Bật lại'}
                          </Button>
                          <RowEditButton label={`Sửa loại ${c.name}`} onClick={() => setEditingId(c.id)} />
                          <RowDeleteButton label={`Xoá loại ${c.name}`} onClick={() => setDeleting(c)} />
                        </>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <CardLabels />
        </div>
      )}

      <FormDialog title="Thêm loại tài sản" open={adding} onOpenChange={setAdding} size="sm">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cat-name">Tên loại</Label>
              <Input
                id="cat-name"
                placeholder="Ví dụ: Máy lạnh, Thang máy, Đồ vải"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cat-prefix">Tiền tố mã (tuỳ chọn)</Label>
              <Input
                id="cat-prefix"
                placeholder="Ví dụ: ML, TM, CAM"
                value={codePrefix}
                disabled={isStockOnly}
                onChange={(e) => setCodePrefix(e.target.value)}
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <Checkbox checked={isStockOnly} onCheckedChange={(v) => setIsStockOnly(!!v)} />
            Chỉ theo dõi số lượng (không sinh mã từng chiếc, dùng cho đồ vải / dụng cụ)
          </label>
          {adding && <Msg error={error} ok={null} />}
          <div className="flex justify-end">
            <Button
              disabled={pending || !name.trim()}
              onClick={() =>
                run(async () => {
                  const r = await createAssetCategoryAction({
                    name,
                    group: isStockOnly ? 'stock' : 'asset',
                    codePrefix: isStockOnly ? '' : codePrefix,
                  })
                  if (r.ok) {
                    setName('')
                    setCodePrefix('')
                    setIsStockOnly(false)
                    setAdding(false)
                    router.refresh()
                  }
                  return r
                }, 'Đã thêm loại tài sản')
              }
            >
              Thêm loại
            </Button>
          </div>
        </div>
      </FormDialog>

      <Msg error={error} ok={ok} />

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Xoá loại "${deleting?.name ?? ''}"?`}
        description="Chỉ xoá được khi chưa có mẫu chuẩn, tài sản, vật tư hoặc lô mua nào dùng loại này."
        confirmLabel="Xoá"
        destructive
        onConfirm={() => {
          if (!deleting) return
          const id = deleting.id
          setDeleting(null)
          run(async () => {
            const r = await deleteAssetCategoryAction(id)
            if (r.ok) router.refresh()
            return r
          }, 'Đã xoá loại tài sản')
        }}
      />
    </div>
  )
}
