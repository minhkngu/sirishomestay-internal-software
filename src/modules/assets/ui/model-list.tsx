'use client'

import { CardLabels } from '@/components/table-cards'
import { toolbarSelect } from '@/components/list/toolbar-style'
import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { PlusIcon as Plus, MagnifyingGlassIcon as Search } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { useTableFilter } from '@/components/list/table-filter'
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
import {
  createAssetModelAction,
  deleteAssetModelAction,
  getAssetModelUsageAction,
  updateAssetModelAction,
} from '../server/models/actions'
import { CategoryCombobox } from './category-combobox'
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

export function ModelList({
  models,
  categories,
  canEdit = true,
  canDelete = canEdit,
}: {
  models: AssetModelItem[]
  categories: AssetCategoryRow[]
  canEdit?: boolean
  canDelete?: boolean
}) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [categoryId, setCategoryId] = useState<string>('')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<AssetModelItem | null>(null)
  const [deleting, setDeleting] = useState<AssetModelItem | null>(null)
  const [usage, setUsage] = useState<{ id: string; text: string } | null>(null)
  const askDelete = async (m: AssetModelItem) => {
    setDeleting(m)
    setUsage(null)
    const r = await getAssetModelUsageAction(m.id)
    if (!r.ok) return
    const parts = [
      r.data.assets && `${r.data.assets} tài sản`,
      r.data.stock && `${r.data.stock} dòng vật tư`,
      r.data.purchases && `${r.data.purchases} lô mua`,
    ].filter(Boolean)
    setUsage({
      id: m.id,
      text: parts.length
        ? `Đang dùng ở ${parts.join(', ')} nên không xoá được. Hãy sửa mẫu và ẩn đi.`
        : 'Chưa có tài sản, vật tư hay lô mua nào dùng mẫu này.',
    })
  }

  const activeCategories = categories.filter((c) => c.isActive)

  const scoped = useMemo(() => {
    const text = removeDiacritics(q).toLowerCase().trim()
    return models.filter(
      (m) =>
        (!categoryId || m.categoryId === categoryId) &&
        (!text || removeDiacritics(`${m.name} ${m.brand} ${m.model} ${m.categoryName}`).toLowerCase().includes(text)),
    )
  }, [models, q, categoryId])

  const { filtered: shown, controls } = useTableFilter(scoped, [
    { id: 'name', label: 'Sản phẩm', value: (row) => row.name },
    { id: 'brand', label: 'Hãng', value: (row) => row.brand },
    { id: 'model', label: 'Model', value: (row) => row.model },
    { id: 'category', label: 'Loại', value: (row) => row.categoryName },
    { id: 'price', label: 'Giá tham khảo', type: 'number', value: (row) => row.defaultPrice },
  ])
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/70" />
          <Input
            aria-label="Tìm tài sản"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm tên, hãng, model, loại…"
            className="h-9 pl-9 text-[13px]"
          />
        </div>
        <div data-filters className="contents">
          <OptionSelect
            ariaLabel="Lọc loại tài sản"
            className={toolbarSelect}
            value={categoryId}
            onValueChange={setCategoryId}
            options={[
              { value: '', label: 'Mọi loại' },
              ...activeCategories.map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
          {controls}
        </div>
        {canEdit && (
          <Button data-fab size="sm" className="ml-auto" onClick={() => setAdding(true)}>
            <Plus className="size-4" />
            Thêm sản phẩm
          </Button>
        )}
      </div>

      <div className="overflow-x-auto rounded-2xl border border-border/70 bg-card">
        <table data-cards className="w-full text-sm">
          <thead className="hidden lg:table-header-group">
            <tr className="border-b border-border/60 text-left text-[13px] font-medium text-muted-foreground">
              <th className="px-3 py-2.5">Mẫu chuẩn</th>
              <th className="px-3 py-2.5">Hãng</th>
              <th className="px-3 py-2.5">Model</th>
              <th className="px-3 py-2.5">Loại</th>
              <th className="px-3 py-2.5">Nhóm</th>
              <th className="px-3 py-2.5">Đơn vị</th>
              <th className="px-3 py-2.5 text-right">Giá tham khảo</th>
              <th className="w-px whitespace-nowrap px-3 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => (
              <tr
                key={m.id}
                data-record-id={m.id}
                className="border-b border-border/50 last:border-0 hover:bg-muted/25"
              >
                <td data-m="title" className="px-3 py-2.5">
                  <div className="font-medium text-foreground">{m.name}</div>
                  {!m.isActive && <span className="text-xs text-muted-foreground">Đã ẩn</span>}
                </td>
                <td data-m="meta" className="px-3 py-2.5 text-muted-foreground">
                  {m.brand || '—'}
                </td>
                <td data-m="meta" className="px-3 py-2.5 text-muted-foreground">
                  {m.model || '—'}
                </td>
                <td data-m="foot" className="px-3 py-2.5">
                  {m.categoryName}
                </td>
                <td data-m="hide" className="px-3 py-2.5 text-muted-foreground">
                  {ASSET_GROUP_LABELS[m.group]}
                </td>
                <td data-m="hide" className="px-3 py-2.5 text-muted-foreground">
                  {m.unit}
                </td>
                <td data-m="value" className="px-3 py-2.5 text-right font-medium tabular-nums">
                  {formatVND(m.defaultPrice)}
                </td>
                <td data-m="tools" className="px-3 py-2.5 text-right whitespace-nowrap">
                  {(canEdit || canDelete) && (
                    <span className="inline-flex justify-end gap-1">
                      {canEdit && <RowEditButton label={`Sửa ${m.name}`} onClick={() => setEditing(m)} />}
                      {canDelete && <RowDeleteButton label={`Xoá ${m.name}`} onClick={() => void askDelete(m)} />}
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-sm text-muted-foreground">
                  Chưa có mẫu chuẩn nào khớp bộ lọc.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <CardLabels />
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
        description={usage && usage.id === deleting?.id ? usage.text : 'Đang kiểm tra nơi dùng mẫu này…'}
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

export function ModelFormDialog({
  categories,
  edit,
  initialName = '',
  onCreated,
  onClose,
}: {
  categories: AssetCategoryRow[]
  edit?: AssetModelItem
  initialName?: string
  onCreated?: (m: AssetModelItem) => void
  onClose: () => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [categoryId, setCategoryId] = useState(edit?.categoryId ?? '')
  const [categoryName, setCategoryName] = useState(edit?.categoryName ?? '')
  const [group, setGroup] = useState<AssetGroup>(edit?.group ?? 'asset')
  const [name, setName] = useState(edit?.name ?? initialName)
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
        categoryId: categoryId || undefined,
        categoryName: categoryId ? undefined : categoryName,
        group,
        name,
        brand,
        model,
        unit,
        defaultPrice: Number(defaultPrice || 0),
        note,
        isActive,
      }
      if (edit) {
        const r = await updateAssetModelAction(edit.id, payload)
        if (!r.ok) return void setError(r.error)
        toast.success('Đã lưu sản phẩm')
        onClose()
        router.refresh()
        return
      }
      const r = await createAssetModelAction(payload)
      if (!r.ok) return void setError(r.error)
      const matched = categories.find(
        (c) => c.id === categoryId || c.name.trim().toLowerCase() === categoryName.trim().toLowerCase(),
      )
      toast.success('Đã thêm sản phẩm vào danh mục')
      onCreated?.({
        id: r.data.id,
        categoryId: matched?.id ?? categoryId,
        categoryName: matched?.name ?? categoryName.trim(),
        group: matched?.group ?? group,
        codePrefix: matched?.codePrefix ?? '',
        name: name.trim(),
        brand: brand.trim(),
        model: model.trim(),
        unit: unit.trim() || 'cái',
        defaultPrice: Number(defaultPrice || 0),
        note: note.trim(),
        isActive: true,
      })
      onClose()
      router.refresh()
    })
  }

  return (
    <FormDialog
      title={edit ? 'Sửa sản phẩm' : 'Thêm sản phẩm vào danh mục'}
      description="Chọn hoặc gõ tên loại mới, chọn kiểu quản lý (từng chiếc hoặc số lượng) dùng thống nhất khi mua hàng."
      open
      onOpenChange={(o) => !o && onClose()}
      size="sm"
    >
      <div className="space-y-3.5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="mdl-cat">Loại</Label>
            <CategoryCombobox
              id="mdl-cat"
              categories={categories}
              value={categoryName}
              onChange={(nextName, matchedId) => {
                setCategoryName(nextName)
                setCategoryId(matchedId ?? '')
                if (matchedId) {
                  const found = categories.find((c) => c.id === matchedId)
                  if (found) setGroup(found.group)
                }
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mdl-group">Kiểu quản lý</Label>
            <OptionSelect
              id="mdl-group"
              ariaLabel="Kiểu quản lý"
              value={group}
              onValueChange={(next) => setGroup(next as AssetGroup)}
              options={[
                { value: 'asset', label: ASSET_GROUP_LABELS.asset },
                { value: 'stock', label: ASSET_GROUP_LABELS.stock },
              ]}
            />
          </div>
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
          <Button disabled={pending || !name.trim() || (!categoryId && !categoryName.trim())} onClick={submit}>
            {edit ? 'Lưu' : 'Thêm'}
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
