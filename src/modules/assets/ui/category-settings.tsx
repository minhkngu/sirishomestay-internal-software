'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { OptionSelect } from '@/components/option-select'
import { RowDeleteButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Msg, useRun } from '@/components/use-run'
import { ASSET_GROUP_LABELS, type AssetGroup } from '@/domain/asset-labels'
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

const GROUPS: AssetGroup[] = ['room_asset', 'infrastructure', 'stock']

export function CategorySettings({ categories }: { categories: AssetCategoryRow[] }) {
  const router = useRouter()
  const { pending, error, ok, run } = useRun()
  const [drafts, setDrafts] = useState<Record<string, { name: string; group: AssetGroup; codePrefix: string }>>(
    Object.fromEntries(categories.map((c) => [c.id, { name: c.name, group: c.group, codePrefix: c.codePrefix }])),
  )
  const [name, setName] = useState('')
  const [group, setGroup] = useState<AssetGroup>('room_asset')
  const [codePrefix, setCodePrefix] = useState('')
  const [deleting, setDeleting] = useState<AssetCategoryRow | null>(null)

  const getDraft = (c: AssetCategoryRow) => drafts[c.id] ?? { name: c.name, group: c.group, codePrefix: c.codePrefix }

  return (
    <div className="max-w-3xl space-y-5">
      <p className="text-sm text-muted-foreground">
        Danh mục loại tài sản cố định dùng khi tạo Mẫu chuẩn, Tài sản và Mua hàng. Loại đã dùng không xoá được, chỉ có
        thể ẩn để không chọn cho mục mới.
      </p>

      {GROUPS.map((g) => {
        const rows = categories.filter((c) => c.group === g)
        if (!rows.length) return null
        return (
          <div key={g} className="space-y-2">
            <h3 className="text-sm font-medium text-foreground">{ASSET_GROUP_LABELS[g]}</h3>
            <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
              <table className="w-full text-[13px]">
                <thead className="border-b border-border/70 text-left">
                  <tr>
                    <th className="px-3 py-2.5 font-medium text-muted-foreground">Tên loại</th>
                    {g !== 'stock' && (
                      <th className="w-28 px-3 py-2.5 font-medium text-muted-foreground">Tiền tố mã</th>
                    )}
                    <th className="w-28 px-3 py-2.5 font-medium text-muted-foreground">Trạng thái</th>
                    <th className="w-44 px-3 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => {
                    const d = getDraft(c)
                    return (
                      <tr key={c.id} className="border-t border-border/50">
                        <td className="p-2">
                          <Input
                            aria-label={`Tên loại ${c.name}`}
                            value={d.name}
                            onChange={(e) => setDrafts({ ...drafts, [c.id]: { ...d, name: e.target.value } })}
                          />
                        </td>
                        {g !== 'stock' && (
                          <td className="p-2">
                            <Input
                              aria-label={`Tiền tố ${c.name}`}
                              placeholder="ML"
                              value={d.codePrefix}
                              onChange={(e) => setDrafts({ ...drafts, [c.id]: { ...d, codePrefix: e.target.value } })}
                            />
                          </td>
                        )}
                        <td className="p-2 text-muted-foreground">{c.isActive ? 'Đang dùng' : 'Đã ẩn'}</td>
                        <td className="flex items-center justify-end gap-1.5 whitespace-nowrap p-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={pending}
                            onClick={() =>
                              run(async () => {
                                const r = await updateAssetCategoryAction(c.id, {
                                  name: d.name,
                                  codePrefix: d.codePrefix,
                                })
                                if (r.ok) router.refresh()
                                return r
                              })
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
                          <RowDeleteButton label={`Xoá loại ${c.name}`} onClick={() => setDeleting(c)} />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      })}

      <div className="max-w-lg space-y-3 rounded-2xl border border-border/80 bg-card p-4">
        <h3 className="text-sm font-medium">Thêm loại tài sản</h3>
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
            <Label htmlFor="cat-group">Nhóm theo dõi</Label>
            <OptionSelect
              id="cat-group"
              ariaLabel="Nhóm theo dõi"
              value={group}
              onValueChange={(v) => setGroup(v as AssetGroup)}
              options={GROUPS.map((g) => ({ value: g, label: ASSET_GROUP_LABELS[g] }))}
            />
          </div>
          {group !== 'stock' && (
            <div className="space-y-1.5">
              <Label htmlFor="cat-prefix">Tiền tố sinh mã (tuỳ chọn)</Label>
              <Input
                id="cat-prefix"
                placeholder="Ví dụ: ML, TM, CAM"
                value={codePrefix}
                onChange={(e) => setCodePrefix(e.target.value)}
              />
            </div>
          )}
        </div>
        <Button
          disabled={pending || !name.trim()}
          onClick={() =>
            run(async () => {
              const r = await createAssetCategoryAction({
                name,
                group,
                codePrefix: group === 'stock' ? '' : codePrefix,
              })
              if (r.ok) {
                setName('')
                setCodePrefix('')
                router.refresh()
              }
              return r
            }, 'Đã thêm loại tài sản')
          }
        >
          Thêm loại
        </Button>
      </div>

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
