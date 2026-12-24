'use client'

import { toolbarSelect } from '@/components/list/toolbar-style'
import { TAG_SIZE } from '@/components/status-chip'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { PackageIcon as PackagePlus, MagnifyingGlassIcon as Search } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { useTableFilter } from '@/components/list/table-filter'
import { Pager } from '@/components/list/pager'
import { usePager } from '@/components/list/use-list-params'
import { RoomPlate } from '@/components/room-plate'
import { RowActions, RowDeleteButton, RowEditButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { formatVND } from '@/domain/money'
import {
  ASSET_CONDITION,
  ASSET_GROUP_LABELS,
  ASSET_STATE_OPTIONS,
  ASSET_STATUS_LABELS,
  getAssetUnifiedState,
  type AssetGroup,
} from '@/domain/asset-labels'
import type { AssetStatus } from '@/domain/statuses'
import { removeDiacritics } from '@/domain/text'
import { deleteAssetAction } from '../server/assets/actions'
import { deleteStockAction } from '../server/stock/actions'
import { AssetEditDialog } from './asset-edit-dialog'
import type { AssetCategoryRow } from './category-settings'
import { LocationFilters } from './location-filters'
import { MoveDialog } from './move-dialog'
import { PurchaseHoverBadge, type PurchaseHoverInfo } from './purchase-hover-badge'
import { EditStockItemDialog } from './stock-dialogs'
import { InventoryUpdateDialog, type InventoryTarget } from './inventory-update-dialog'
import type { StockRow } from './stock-table'
import type { TreeFacility } from './location-types'
import type { AssetModelItem } from './model-list'

export type AssetRow = {
  id: string
  code: string
  name: string
  brand: string
  model: string
  category: string
  categoryId: string | null
  modelId: string | null
  locationNote: string
  note: string
  value: number
  condition: string
  status: string
  locationKind: string
  locationId: string
  facilityId: string
  purchaseId: string | null
}

/** Nhãn trạng thái thống nhất người dùng nhìn thấy: Tốt, Trầy xước, Hỏng, Đã thanh lý. */
export function assetState(a: AssetRow): string {
  return getAssetUnifiedState(a.condition, a.status as AssetStatus)
}

function stateTone(state: string): string {
  if (state === ASSET_CONDITION.good) return 'border-emerald-200/80 bg-emerald-50 text-emerald-800'
  if (state === ASSET_CONDITION.scratched) return 'border-amber-200/80 bg-amber-50 text-amber-800'
  if (state === ASSET_STATUS_LABELS.broken || state === ASSET_CONDITION.damaged)
    return 'border-rose-200/80 bg-rose-50 text-rose-700'
  if (state === ASSET_STATUS_LABELS.disposed) return 'border-border bg-muted/70 text-muted-foreground'
  return 'border-border/80 bg-card text-foreground/80'
}

export function AssetTable({
  assets,
  allAssets,
  stock = [],
  facilities,
  categories = [],
  models = [],
  purchaseMap = {},
  facilityId,
  location,
  onFacilityChange,
  onLocationChange,
  deletableIds = [],
  deletableStockIds = [],
  canEdit = true,
}: {
  assets: AssetRow[]
  allAssets?: AssetRow[]
  stock?: StockRow[]
  facilities: TreeFacility[]
  categories?: AssetCategoryRow[]
  models?: AssetModelItem[]
  purchaseMap?: Record<string, PurchaseHoverInfo>
  facilityId: string
  location: string
  onFacilityChange: (value: string) => void
  onLocationChange: (value: string) => void
  /** Tài sản người dùng có quyền Xoá (theo cơ sở). */
  deletableIds?: string[]
  /** Vật tư người dùng có quyền Xoá (theo cơ sở). */
  deletableStockIds?: string[]
  canEdit?: boolean
}) {
  const router = useRouter()
  const [editing, setEditing] = useState<AssetRow | null>(null)
  const [deleting, setDeleting] = useState<AssetRow | null>(null)
  const [editingStock, setEditingStock] = useState<StockRow | null>(null)
  const [deletingStock, setDeletingStock] = useState<StockRow | null>(null)
  const [inventoryTarget, setInventoryTarget] = useState<InventoryTarget | null>(null)
  const [q, setQ] = useState('')
  const [group, setGroup] = useState<'' | AssetGroup>('')
  const [state, setState] = useState('')
  const [checked, setChecked] = useState<string[]>([])
  const [moving, setMoving] = useState(false)

  const modelsById = useMemo(() => new Map(models.map((m) => [m.id, m] as const)), [models])
  const categoriesById = useMemo(() => new Map(categories.map((c) => [c.id, c] as const)), [categories])
  const roomCode = useMemo(
    () => new Map(facilities.flatMap((f) => f.rooms.map((r) => [r.id, `Phòng ${r.code}`] as const))),
    [facilities],
  )
  const facName = useMemo(() => new Map(facilities.map((f) => [f.id, f.name] as const)), [facilities])

  const where = (facility: string, locationKind: string | null, locationId: string | null) => {
    const sub = facName.get(facility) ?? 'Không rõ toà'
    if (locationKind === 'room') return { top: roomCode.get(locationId ?? '') ?? 'Phòng', sub }
    if (locationKind === 'warehouse') return { top: 'Kho', sub }
    if (locationKind === 'common') return { top: 'Khu chung', sub }
    return { top: locationKind === null ? 'Chưa nhập' : 'Chưa xếp', sub }
  }

  type UnifiedRow = {
    kind: AssetGroup
    key: string
    href: string | null
    code: string
    name: string
    subtitle: string
    category: string
    quantityLabel: string
    loc: { top: string; sub: string }
    locationNote: string
    stateLabel: string
    value: number | null
    purchaseId: string | null
    asset?: AssetRow
    stock?: StockRow
  }

  const unified: UnifiedRow[] = [
    ...assets.map((a) => {
      const m = a.modelId ? modelsById.get(a.modelId) : undefined
      const cat = a.categoryId ? categoriesById.get(a.categoryId) : undefined
      const name = m?.name || a.name
      const brand = a.brand || m?.brand || ''
      const model = a.model || m?.model || ''
      return {
        kind: 'asset' as const,
        key: `a:${a.id}`,
        href: `/assets/${a.id}`,
        code: a.code,
        name,
        subtitle: [name, [brand, model].filter(Boolean).join(' ')].filter(Boolean).join(' · '),
        category: cat?.name || a.category || m?.categoryName || '—',
        quantityLabel: `1 ${m?.unit || 'chiếc'}`,
        loc: where(a.facilityId, a.locationKind, a.locationId),
        locationNote: a.locationNote,
        stateLabel: assetState(a),
        value: a.value,
        purchaseId: a.purchaseId,
        asset: a,
      }
    }),
    ...stock.map((r) => {
      const m = r.modelId ? modelsById.get(r.modelId) : undefined
      const cat = r.categoryId ? categoriesById.get(r.categoryId) : undefined
      const qty = r.quantity ?? 0
      const unit = r.unit || m?.unit || 'cái'
      const brandModel = m ? [m.brand, m.model].filter(Boolean).join(' ') : ''
      const unitPrice = m?.defaultPrice ?? 0
      return {
        kind: 'stock' as const,
        key: `s:${r.itemId}-${r.locationKind ?? 'none'}-${r.locationId ?? 'none'}`,
        href: null,
        code: m?.codePrefix ? `${m.codePrefix}` : 'VT',
        name: m?.name || r.name,
        subtitle: [m?.name || r.name, brandModel].filter(Boolean).join(' · '),
        category: cat?.name || r.category || m?.categoryName || '—',
        quantityLabel: `${qty} ${unit}`,
        loc: where(r.facilityId, r.locationKind, r.locationId),
        locationNote: '',
        stateLabel: qty > 0 ? ASSET_CONDITION.good : 'Hết hàng',
        value: unitPrice > 0 ? unitPrice * qty : null,
        purchaseId: null,
        stock: r,
      }
    }),
  ]

  const {
    filtered: conditionRows,
    controls,
    filterKey,
  } = useTableFilter(unified, [
    { id: 'code', label: 'Mã', value: (row) => row.code },
    { id: 'name', label: 'Sản phẩm', value: (row) => row.name },
    { id: 'category', label: 'Loại', value: (row) => row.category },
    { id: 'location', label: 'Vị trí', value: (row) => `${row.loc.top} · ${row.loc.sub}` },
    { id: 'state', label: 'Tình trạng', value: (row) => row.stateLabel },
    { id: 'value', label: 'Giá trị', type: 'number', value: (row) => row.value },
  ])
  const shown = conditionRows.filter((row) => {
    if (group && row.kind !== group) return false
    if (state && row.stateLabel !== state) return false
    if (q.trim()) {
      const needle = removeDiacritics(q).toLowerCase().trim()
      const haystack = `${row.code} ${row.name} ${row.subtitle} ${row.category} ${row.quantityLabel} ${row.locationNote} ${row.loc.top} ${row.loc.sub}`
      return removeDiacritics(haystack).toLowerCase().includes(needle)
    }
    return true
  })
  const { pageRows, pager } = usePager(shown, 'assets', `${facilityId}|${location}|${group}|${state}|${q}|${filterKey}`)
  // Khoá chọn: tài sản theo id, vật tư theo dòng (một vật tư có thể nằm ở nhiều vị trí). Vật tư hết hàng hoặc chưa có vị trí thì không có gì để chuyển.
  const pickKey = (row: (typeof shown)[number]) =>
    row.asset ? row.asset.id : row.stock && (row.stock.quantity ?? 0) > 0 && row.stock.locationKind ? row.key : null
  const shownKeys = new Set(shown.flatMap((row) => pickKey(row) ?? []))
  const chosen = assets.filter((a) => checked.includes(a.id) && shownKeys.has(a.id))
  const chosenIds = chosen.map((item) => item.id)
  const chosenStock = shown.flatMap((row) =>
    row.stock && checked.includes(row.key) && shownKeys.has(row.key) ? [row.stock] : [],
  )
  const chosenCount = chosen.length + chosenStock.length
  const facilityIds = new Set([...chosen.map((a) => a.facilityId), ...chosenStock.map((s) => s.facilityId)])
  const oneFacility = facilityIds.size === 1
  const toggle = (id: string) => setChecked(checked.includes(id) ? checked.filter((x) => x !== id) : [...checked, id])
  const pageIds = pageRows.map(pickKey).filter((id): id is string => !!id)
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => checked.includes(id))
  const someOnPage = pageIds.some((id) => checked.includes(id))
  const toggleAllOnPage = () =>
    setChecked(allOnPage ? checked.filter((id) => !pageIds.includes(id)) : [...new Set([...checked, ...pageIds])])

  const stateChip = (label: string) => {
    return <span className={cn(TAG_SIZE, stateTone(label))}>{label}</span>
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/70" />
          <Input
            aria-label="Tìm tài sản"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm mã, tên, loại…"
            className="h-9 pl-9 text-[13px]"
          />
        </div>
        <div data-filters className="contents">
          <LocationFilters
            facilities={facilities}
            facilityId={facilityId}
            location={location}
            onFacilityChange={onFacilityChange}
            onLocationChange={onLocationChange}
          />
          <Select
            value={group || 'all'}
            onValueChange={(value) => setGroup(value && value !== 'all' ? (value as AssetGroup) : '')}
            items={[
              { value: 'all', label: 'Kiểu quản lý' },
              { value: 'asset', label: ASSET_GROUP_LABELS.asset },
              { value: 'stock', label: ASSET_GROUP_LABELS.stock },
            ]}
          >
            <SelectTrigger aria-label="Lọc kiểu quản lý" className={toolbarSelect}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="start">
              <SelectItem value="all">Kiểu quản lý</SelectItem>
              <SelectItem value="asset">{ASSET_GROUP_LABELS.asset}</SelectItem>
              <SelectItem value="stock">{ASSET_GROUP_LABELS.stock}</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={state || 'all'}
            onValueChange={(value) => setState(value && value !== 'all' ? value : '')}
            items={[{ value: 'all', label: 'Tình trạng' }, ...ASSET_STATE_OPTIONS.map((s) => ({ value: s, label: s }))]}
          >
            <SelectTrigger aria-label="Lọc tình trạng" className={toolbarSelect}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="start">
              <SelectItem value="all">Tình trạng</SelectItem>
              {ASSET_STATE_OPTIONS.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {controls}
        </div>
      </div>

      <div className="space-y-3">
        {canEdit && chosenCount > 0 && !moving && (
          <div className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-lg items-center justify-between gap-3 rounded-2xl border border-border/80 bg-card px-4 py-3 ring-1 ring-foreground/10 md:left-auto md:right-6 md:mx-0 md:w-[26rem]">
            <span className="whitespace-nowrap text-sm">
              Đã chọn <strong className="tabular-nums">{chosenCount}</strong> mục
            </span>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => setChecked([])}>
                Bỏ chọn
              </Button>
              <Button size="sm" onClick={() => setMoving(true)}>
                Chuyển {chosenCount}
                <span className="hidden sm:inline"> mục</span>
              </Button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto rounded-2xl border border-border/70 bg-card">
          <table className="w-full text-sm">
            <thead className="hidden lg:table-header-group">
              <tr className="border-b border-border/60 text-left text-[13px] font-medium text-muted-foreground">
                <th className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox"
                    className="block"
                    aria-label="Chọn tất cả"
                    checked={allOnPage}
                    ref={(el) => {
                      if (el) el.indeterminate = someOnPage && !allOnPage
                    }}
                    onChange={toggleAllOnPage}
                  />
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">Mã</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Sản phẩm</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Lô mua</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Loại</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Kiểu quản lý</th>
                <th className="px-3 py-2.5 text-right whitespace-nowrap">Số lượng</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Vị trí</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Toà</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Tình trạng</th>
                <th className="px-3 py-2.5 text-right whitespace-nowrap">Giá trị</th>
                <th className="px-2 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row) => (
                <tr
                  key={row.key}
                  className="relative grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 border-b border-border/50 px-3 py-2.5 last:border-0 hover:bg-muted/25 lg:table-row lg:px-0 lg:py-0"
                >
                  <td className="col-start-3 row-start-2 mr-10 self-center justify-self-end lg:col-auto lg:row-auto lg:mr-0 lg:w-10 lg:justify-self-auto lg:px-3 lg:py-3 lg:align-middle">
                    {pickKey(row) && (
                      <input
                        type="checkbox"
                        className="block max-lg:size-5"
                        aria-label={`Chọn ${row.asset ? row.code : row.name}`}
                        checked={checked.includes(pickKey(row)!)}
                        onChange={() => toggle(pickKey(row)!)}
                      />
                    )}
                  </td>
                  {/* Điện thoại: biển phòng cho biết đồ đang ở đâu trước, rồi mới đến tên đồ. */}
                  <td className="col-start-1 row-span-2 row-start-1 self-center lg:hidden">
                    <RoomPlate
                      code={row.loc.top === 'Khu chung' ? 'Chung' : row.loc.top.replace(/^Phòng /, '')}
                      place={row.loc.sub}
                      tone={row.loc.top.startsWith('Chưa') ? 'none' : 'plain'}
                    />
                  </td>
                  <td className="col-start-2 row-start-1 min-w-0 max-lg:flex max-lg:flex-col-reverse lg:col-auto lg:row-auto lg:px-3 lg:py-3 lg:whitespace-nowrap">
                    <div className="flex flex-wrap items-center gap-1.5 max-lg:text-xs max-lg:text-muted-foreground">
                      {row.href ? (
                        <Link
                          prefetch={false}
                          href={row.href}
                          className="font-medium text-foreground hover:text-primary max-lg:font-normal max-lg:text-muted-foreground"
                        >
                          {row.code}
                        </Link>
                      ) : (
                        <span className="font-medium text-foreground max-lg:font-normal max-lg:text-muted-foreground">
                          {row.code}
                        </span>
                      )}
                      {row.stock && <span className="lg:hidden">{row.quantityLabel}</span>}
                      {row.locationNote && <span className="lg:hidden">{row.locationNote}</span>}
                    </div>
                    <div className="line-clamp-2 text-sm font-medium break-words lg:hidden">
                      {row.href ? (
                        <Link prefetch={false} href={row.href}>
                          {row.subtitle}
                        </Link>
                      ) : (
                        row.subtitle
                      )}
                    </div>
                  </td>
                  <td className="hidden max-w-64 truncate text-muted-foreground lg:table-cell lg:px-3 lg:py-3">
                    {row.subtitle || '—'}
                  </td>
                  <td className="hidden whitespace-nowrap lg:table-cell lg:px-3 lg:py-3">
                    {row.purchaseId ? (
                      <PurchaseHoverBadge purchaseId={row.purchaseId} info={purchaseMap[row.purchaseId]} />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="hidden whitespace-nowrap text-muted-foreground lg:table-cell lg:px-3 lg:py-3">
                    {row.category}
                  </td>
                  <td className="hidden whitespace-nowrap lg:table-cell lg:px-3 lg:py-3">
                    <span
                      className={cn(
                        TAG_SIZE,
                        row.kind === 'asset'
                          ? 'border-border/80 bg-muted/40 text-foreground'
                          : 'border-sky-200/80 bg-sky-50 text-sky-800',
                      )}
                    >
                      {row.kind === 'asset' ? 'Từng chiếc' : 'Số lượng'}
                    </span>
                  </td>
                  <td className="hidden text-right font-medium tabular-nums whitespace-nowrap lg:table-cell lg:px-3 lg:py-3">
                    {row.quantityLabel}
                  </td>
                  <td className="hidden truncate lg:table-cell lg:px-3 lg:py-3 lg:text-sm lg:text-foreground">
                    {row.loc.top}
                    <span className="lg:hidden"> · {row.loc.sub}</span>
                    {row.locationNote ? ` (${row.locationNote})` : ''}
                  </td>
                  <td className="hidden whitespace-nowrap text-muted-foreground lg:table-cell lg:px-3 lg:py-3">
                    {row.loc.sub}
                  </td>
                  <td
                    className={cn(
                      'col-start-2 row-start-2 self-center lg:col-auto lg:row-auto lg:px-3 lg:py-3',
                      // Tốt là bình thường, điện thoại không nhắc lại.
                      row.stateLabel === ASSET_CONDITION.good && 'max-lg:hidden',
                    )}
                  >
                    {stateChip(row.stateLabel)}
                  </td>
                  <td className="col-start-3 row-start-1 text-right font-medium tabular-nums whitespace-nowrap lg:col-auto lg:row-auto lg:px-3 lg:py-3">
                    {row.value !== null ? formatVND(row.value) : '—'}
                  </td>
                  <td className="flex items-center justify-end gap-0.5 whitespace-nowrap max-lg:absolute max-lg:right-1 max-lg:bottom-0.5 lg:col-auto lg:table-cell lg:px-2 lg:py-3 lg:text-right">
                    {!canEdit ? null : row.asset ? (
                      <RowActions>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          data-row-icon="stock"
                          data-row-label="Cập nhật kho"
                          aria-label={`Cập nhật kho ${row.code}`}
                          title="Cập nhật kho"
                          onClick={() => setInventoryTarget({ kind: 'asset', asset: row.asset! })}
                        >
                          <PackagePlus className="size-3.5" />
                        </Button>
                        <RowEditButton label={`Sửa ${row.code}`} onClick={() => setEditing(row.asset!)} />
                        {deletableIds.includes(row.asset.id) && (
                          <RowDeleteButton label={`Xoá ${row.code}`} onClick={() => setDeleting(row.asset!)} />
                        )}
                      </RowActions>
                    ) : (
                      row.stock && (
                        <RowActions>
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="ghost"
                            data-row-icon="stock"
                            data-row-label="Cập nhật kho"
                            aria-label={`Cập nhật kho ${row.name}`}
                            title="Cập nhật kho"
                            onClick={() => setInventoryTarget({ kind: 'stock', stock: row.stock! })}
                          >
                            <PackagePlus className="size-3.5" />
                          </Button>
                          <RowEditButton label={`Sửa ${row.name}`} onClick={() => setEditingStock(row.stock!)} />
                          {deletableStockIds.includes(row.stock.itemId) && (
                            <RowDeleteButton label={`Xoá ${row.name}`} onClick={() => setDeletingStock(row.stock!)} />
                          )}
                        </RowActions>
                      )
                    )}
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-sm text-muted-foreground">
                    Không có tài sản phù hợp với bộ lọc.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Pager {...pager} />
      </div>

      {editing && (
        <AssetEditDialog
          asset={editing}
          categories={categories}
          purchaseInfo={editing.purchaseId ? purchaseMap[editing.purchaseId] : undefined}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Xoá tài sản ${deleting?.code ?? ''}?`}
        description="Chỉ xoá được tài sản chưa có lịch sử sử dụng. Đã có lịch sử thì hãy chuyển sang trạng thái Đã thanh lý."
        confirmLabel="Xoá"
        destructive
        onConfirm={async () => {
          if (!deleting) return
          const r = await deleteAssetAction(deleting.id)
          if (!r.ok) return void toast.error(r.error)
          toast.success('Đã xoá tài sản')
          setDeleting(null)
          router.refresh()
        }}
      />
      <InventoryUpdateDialog
        target={inventoryTarget}
        facilities={facilities}
        candidates={
          inventoryTarget?.kind === 'asset'
            ? (allAssets ?? assets)
                .filter(
                  (x) =>
                    x.id !== inventoryTarget.asset.id &&
                    x.facilityId === inventoryTarget.asset.facilityId &&
                    x.status === 'in_use' &&
                    (x.locationKind === 'warehouse' || x.locationKind === 'unassigned'),
                )
                .map((x) => ({
                  id: x.id,
                  code: x.code,
                  name: x.name,
                  brand: x.brand,
                  model: x.model,
                }))
            : []
        }
        open={!!inventoryTarget}
        onOpenChange={(o) => !o && setInventoryTarget(null)}
      />
      {editingStock && (
        <EditStockItemDialog item={editingStock} categories={categories} onClose={() => setEditingStock(null)} />
      )}
      <ConfirmDialog
        open={!!deletingStock}
        onOpenChange={(o) => !o && setDeletingStock(null)}
        title={`Xoá vật tư ${deletingStock?.name ?? ''}?`}
        description="Chỉ xoá được vật tư đã hết tồn kho (SL = 0)."
        confirmLabel="Xoá"
        destructive
        onConfirm={async () => {
          if (!deletingStock) return
          const r = await deleteStockAction(deletingStock.itemId)
          if (!r.ok) return void toast.error(r.error)
          toast.success('Đã xoá vật tư')
          setDeletingStock(null)
          router.refresh()
        }}
      />
      {moving && (
        <MoveDialog
          facilities={facilities}
          defaultFacilityId={oneFacility ? [...facilityIds][0] : ''}
          assetIds={chosenIds}
          stockRows={chosenStock}
          onCancel={() => setMoving(false)}
          onDone={() => {
            setMoving(false)
            setChecked([])
            router.refresh()
          }}
        />
      )}
    </div>
  )
}
