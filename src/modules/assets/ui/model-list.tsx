'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { RowDeleteButton, RowEditButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { ASSET_GROUP_LABELS, type AssetGroup } from '@/domain/asset-labels'
import { formatVND } from '@/domain/money'
import { removeDiacritics } from '@/domain/text'
import { createAssetModelAction, deleteAssetModelAction, updateAssetModelAction } from '../server/models/actions'
import type { AssetCategoryRow } from './category-settings'

export type AssetModelItem = {
  id: string
  categoryId: string
  categoryName: string
  group: AssetGroup
  codePrefix: string
  name: string
  brand: string
  model: string
  unit: string
  defaultPrice: number
  note: string
  isActive: boolean
}

export function ModelList({ models, categories }: { models: AssetModelItem[]; categories: AssetCategoryRow[] }) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [group, setGroup] = useState<string>('')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<AssetModelItem | null>(null)
  const [deleting, setDeleting] = useState<AssetModelItem | null>(null)

  const activeCategories = categories.filter((c) => c.isActive)

  const shown = useMemo(() => {
    const text = removeDiacritics(q).toLowerCase().trim()
    return models.filter(
      (m) =>
        (!group || m.group === group) &&
        (!text || removeDiacritics(`${m.name} ${m.brand} ${m.model} ${m.categoryName}`).toLowerCase().includes(text)),
    )
  }, [models, q, group])

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/70" />
          <Input
            aria-label="Tìm mẫu chuẩn"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm tên, hãng, model, loại…"
            className="h-9 pl-9"
          />
        </div>
        <OptionSelect
          ariaLabel="Lọc nhóm"
          className="w-full sm:w-44"
          value={group}
          onValueChange={setGroup}
          options={[
            { value: '', label: 'Mọi nhóm' },
            ...(Object.keys(ASSET_GROUP_LABELS) as AssetGroup[]).map((g) => ({
              value: g,
              label: ASSET_GROUP_LABELS[g],
            })),
          ]}
        />
        <Button
          size="sm"
          className="ml-auto h-9"
          disabled={activeCategories.length === 0}
          onClick={() => setAdding(true)}
        >
          <Plus className="size-4" />
          Thêm mẫu chuẩn
        </Button>
      </div>

      {activeCategories.length === 0 && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Chưa có loại tài sản nào trong Cài đặt. Vào mục Cài đặt → Loại tài sản để tạo trước.
        </p>
      )}

      <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
        <table className="w-full text-sm">
          <thead className="hidden lg:table-header-group">
            <tr className="border-b border-border/60 text-left text-[13px] font-medium text-muted-foreground">
              <th className="px-3 py-2.5">Mẫu chuẩn</th>
              <th className="px-3 py-2.5">Hãng / Model</th>
              <th className="px-3 py-2.5">Loại / Nhóm</th>
              <th className="px-3 py-2.5">Đơn vị</th>
              <th className="px-3 py-2.5 text-right">Giá tham khảo</th>
              <th className="w-24 px-3 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => (
              <tr key={m.id} className="border-b border-border/50 last:border-0 hover:bg-muted/25">
                <td className="px-3 py-2.5">
                  <div className="font-medium text-foreground">{m.name}</div>
                  {!m.isActive && <span className="text-xs text-muted-foreground">Đã ẩn</span>}
                </td>
                <td className="px-3 py-2.5 text-muted-foreground">
                  {[m.brand, m.model].filter(Boolean).join(' · ') || '—'}
                </td>
                <td className="px-3 py-2.5">
                  <div>{m.categoryName}</div>
                  <div className="text-xs text-muted-foreground">{ASSET_GROUP_LABELS[m.group]}</div>
                </td>
                <td className="px-3 py-2.5 text-muted-foreground">{m.unit}</td>
                <td className="px-3 py-2.5 text-right font-medium tabular-nums">{formatVND(m.defaultPrice)}</td>
                <td className="px-3 py-2.5 text-right">
                  <span className="inline-flex justify-end gap-1">
                    <RowEditButton label={`Sửa ${m.name}`} onClick={() => setEditing(m)} />
                    <RowDeleteButton label={`Xoá ${m.name}`} onClick={() => setDeleting(m)} />
                  </span>
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted-foreground">
                  Chưa có mẫu chuẩn nào khớp bộ lọc.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {(adding || editing) && (
        <ModelFormDialog
          categories={activeCategories}
          edit={editing ?? undefined}
          onClose={() => {
            setAdding(false)
            setEditing(null)
          }}
        />
      )}

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Xoá mẫu "${deleting?.name ?? ''}"?`}
        description="Chỉ xoá được khi chưa có tài sản, vật tư hoặc lô mua hàng gắn với mẫu này."
        confirmLabel="Xoá"
        destructive
        onConfirm={async () => {
          if (!deleting) return
          const r = await deleteAssetModelAction(deleting.id)
          if (!r.ok) return void toast.error(r.error)
          toast.success('Đã xoá mẫu chuẩn')
          setDeleting(null)
          router.refresh()
        }}
      />
    </div>
  )
}

function ModelFormDialog({
  categories,
  edit,
  onClose,
}: {
  categories: AssetCategoryRow[]
  edit?: AssetModelItem
  onClose: () => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [categoryId, setCategoryId] = useState(edit?.categoryId ?? categories[0]?.id ?? '')
  const [name, setName] = useState(edit?.name ?? '')
  const [brand, setBrand] = useState(edit?.brand ?? '')
  const [model, setModel] = useState(edit?.model ?? '')
  const [unit, setUnit] = useState(edit?.unit ?? 'cái')
  const [defaultPrice, setDefaultPrice] = useState(edit ? String(edit.defaultPrice) : '')
  const [note, setNote] = useState(edit?.note ?? '')
  const [isActive, setIsActive] = useState(edit?.isActive ?? true)
  const [error, setError] = useState<string | null>(null)

  const submit = () => {
    setError(null)
    start(async () => {
      const payload = {
        categoryId,
        name,
        brand,
        model,
        unit,
        defaultPrice: Number(defaultPrice || 0),
        note,
        isActive,
      }
      const r = edit ? await updateAssetModelAction(edit.id, payload) : await createAssetModelAction(payload)
      if (!r.ok) return void setError(r.error)
      toast.success(edit ? 'Đã lưu mẫu chuẩn' : 'Đã thêm mẫu chuẩn')
      onClose()
      router.refresh()
    })
  }

  return (
    <FormDialog
      title={edit ? 'Sửa mẫu chuẩn' : 'Thêm mẫu chuẩn'}
      description="Chốt tên, loại, hãng và model dùng thống nhất khi mua hàng và quản lý tài sản."
      open
      onOpenChange={(o) => !o && onClose()}
      size="sm"
    >
      <div className="space-y-3.5">
        <div className="space-y-1.5">
          <Label htmlFor="mdl-cat">Loại tài sản</Label>
          <OptionSelect
            id="mdl-cat"
            value={categoryId}
            onValueChange={setCategoryId}
            options={categories.map((c) => ({ value: c.id, label: `${c.name} (${ASSET_GROUP_LABELS[c.group]})` }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="mdl-name">Tên mẫu</Label>
          <Input
            id="mdl-name"
            placeholder="Ví dụ: Máy lạnh Daikin Inverter 1HP"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="mdl-brand">Hãng</Label>
            <Input id="mdl-brand" placeholder="Daikin" value={brand} onChange={(e) => setBrand(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mdl-model">Model</Label>
            <Input id="mdl-model" placeholder="FTKB25" value={model} onChange={(e) => setModel(e.target.value)} />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="mdl-unit">Đơn vị</Label>
            <Input id="mdl-unit" placeholder="cái, bộ, cây…" value={unit} onChange={(e) => setUnit(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mdl-price">Giá tham khảo</Label>
            <MoneyInput id="mdl-price" value={defaultPrice} onValueChange={setDefaultPrice} placeholder="0" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="mdl-note">Ghi chú</Label>
          <Input id="mdl-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {edit && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            Đang sử dụng (cho chọn khi mua mới)
          </label>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Huỷ
          </Button>
          <Button disabled={pending || !name.trim() || !categoryId} onClick={submit}>
            {edit ? 'Lưu' : 'Thêm'}
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
