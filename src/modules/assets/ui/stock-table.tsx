'use client'

import {} from '@/components/list/toolbar-style'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { PackageIcon as PackagePlus, MagnifyingGlassIcon as Search } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { useTableFilter } from '@/components/list/table-filter'
import { Pager } from '@/components/list/pager'
import { usePager } from '@/components/list/use-list-params'
import { RowDeleteButton, RowEditButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { removeDiacritics } from '@/domain/text'
import { LocationFilters } from './location-filters'
import type { AssetCategoryRow } from './category-settings'
import type { TreeFacility } from './location-types'
import type { AssetModelItem } from './model-list'
import { deleteStockAction } from '../server/stock/actions'
import { AddStockItemDialog, EditStockItemDialog, StockMoveDialog } from './stock-dialogs'

export type StockRow = {
  itemId: string
  modelId?: string | null
  categoryId?: string | null
  name: string
  unit: string
  category: string
  facilityId: string
  locationKind: string | null
  locationId: string | null
  quantity: number | null
}

export function StockTable({
  facilities,
  rows,
  categories = [],
  models = [],
  facilityId,
  location,
  onFacilityChange,
  onLocationChange,
  deletableItemIds = [],
}: {
  facilities: TreeFacility[]
  rows: StockRow[]
  categories?: AssetCategoryRow[]
  models?: AssetModelItem[]
  facilityId: string
  location: string
  onFacilityChange: (value: string) => void
  onLocationChange: (value: string) => void
  /** Vật tư người dùng có quyền Xoá (theo cơ sở). */
  deletableItemIds?: string[]
}) {
  const router = useRouter()
  const [editing, setEditing] = useState<StockRow | null>(null)
  const [deleting, setDeleting] = useState<StockRow | null>(null)
  const [q, setQ] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)

  const facName = useMemo(() => new Map(facilities.map((f) => [f.id, f.name] as const)), [facilities])
  const roomCode = useMemo(
    () => new Map(facilities.flatMap((f) => f.rooms.map((r) => [r.id, `Phòng ${r.code}`] as const))),
    [facilities],
  )

  const where = (r: StockRow) => {
    const sub = facName.get(r.facilityId) ?? 'Không rõ toà'
    if (r.locationKind === 'room') return { top: roomCode.get(r.locationId ?? '') ?? 'Phòng', sub }
    if (r.locationKind === 'warehouse') return { top: 'Kho', sub }
    if (r.locationKind === 'common') return { top: 'Khu chung', sub }
    return { top: 'Chưa nhập', sub }
  }

  const { filtered, controls, filterKey } = useTableFilter(rows, [
    { id: 'name', label: 'Vật tư', value: (row) => row.name },
    { id: 'category', label: 'Loại', value: (row) => row.category },
    { id: 'location', label: 'Vị trí', value: (row) => `${where(row).top} · ${where(row).sub}` },
    { id: 'quantity', label: 'Số lượng', type: 'number', value: (row) => row.quantity },
  ])
  const shown = filtered.filter((r) => {
    if (!q.trim()) return true
    const loc = where(r)
    const haystack = `${r.name} ${r.category} ${r.unit} ${loc.top} ${loc.sub}`
    return removeDiacritics(haystack).toLowerCase().includes(removeDiacritics(q).toLowerCase().trim())
  })
  const { pageRows, pager } = usePager(shown, 'stock', `${facilityId}|${location}|${q}|${filterKey}`)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/70" />
          <Input
            aria-label="Tìm vật tư"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm vật tư, vị trí…"
            className="h-9 pl-9 text-[13px]"
          />
        </div>
        <LocationFilters
          facilities={facilities}
          facilityId={facilityId}
          location={location}
          onFacilityChange={onFacilityChange}
          onLocationChange={onLocationChange}
        />
        {controls}
        <div className="flex gap-2 sm:ml-auto">
          <Button variant="outline" size="sm" onClick={() => setAddOpen(true)}>
            Nhập vật tư có sẵn
          </Button>
          <Button size="sm" onClick={() => setMoveOpen(true)}>
            <PackagePlus className="size-4" />
            Cập nhật kho
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-border/70 bg-card">
        <table className="w-full text-sm">
          <thead className="hidden lg:table-header-group">
            <tr className="border-b border-border/60 text-left text-[13px] font-medium text-muted-foreground">
              <th className="px-3 py-2.5">Vật tư</th>
              <th className="px-3 py-2.5">Loại</th>
              <th className="px-3 py-2.5">Đơn vị</th>
              <th className="px-3 py-2.5">Vị trí</th>
              <th className="px-3 py-2.5">Toà</th>
              <th className="px-3 py-2.5 text-right">Số lượng</th>
              <th className="w-px whitespace-nowrap px-3 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r) => {
              const loc = where(r)
              return (
                <tr
                  key={`${r.itemId}-${r.locationKind}-${r.locationId}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 border-b border-border/50 px-3 py-2.5 last:border-0 hover:bg-muted/25 lg:table-row lg:px-0 lg:py-0"
                >
                  <td className="col-start-1 row-start-1 min-w-0 lg:col-auto lg:row-auto lg:px-3 lg:py-3">
                    <div className="font-medium text-foreground">{r.name}</div>
                    <div className="text-[13px] text-muted-foreground lg:hidden">
                      {[r.category, r.unit].filter(Boolean).join(' · ')}
                    </div>
                  </td>
                  <td className="hidden text-muted-foreground lg:table-cell lg:px-3 lg:py-3">{r.category || '—'}</td>
                  <td className="hidden text-muted-foreground lg:table-cell lg:px-3 lg:py-3">{r.unit || '—'}</td>
                  <td className="col-span-2 col-start-1 row-start-2 text-[13px] text-muted-foreground lg:col-auto lg:col-span-1 lg:row-auto lg:px-3 lg:py-3 lg:text-sm lg:text-foreground">
                    {loc.top} <span className="text-xs text-muted-foreground lg:hidden">· {loc.sub}</span>
                  </td>
                  <td className="hidden text-muted-foreground lg:table-cell lg:px-3 lg:py-3">{loc.sub}</td>
                  <td className="col-start-2 row-start-1 text-right font-medium tabular-nums lg:col-auto lg:row-auto lg:px-3 lg:py-3">
                    {r.quantity ?? 0}
                  </td>
                  <td className="col-span-2 col-start-1 flex justify-end gap-1 lg:col-auto lg:col-span-1 lg:table-cell lg:px-3 lg:py-3 lg:text-right">
                    <RowEditButton label={`Sửa ${r.name}`} onClick={() => setEditing(r)} />
                    {deletableItemIds.includes(r.itemId) && (
                      <RowDeleteButton label={`Xoá ${r.name}`} onClick={() => setDeleting(r)} />
                    )}
                  </td>
                </tr>
              )
            })}
            {shown.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-sm text-muted-foreground">
                  Không có vật tư phù hợp.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Pager {...pager} />

      {editing && <EditStockItemDialog item={editing} categories={categories} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Xoá vật tư ${deleting?.name ?? ''}?`}
        description="Chỉ xoá được khi không còn tồn ở vị trí nào. Lịch sử nhập xuất của vật tư xoá theo."
        confirmLabel="Xoá"
        destructive
        onConfirm={async () => {
          if (!deleting) return
          const r = await deleteStockAction(deleting.itemId)
          if (!r.ok) return void toast.error(r.error)
          toast.success('Đã xoá vật tư')
          setDeleting(null)
          router.refresh()
        }}
      />
      <AddStockItemDialog facilities={facilities} models={models} open={addOpen} onOpenChange={setAddOpen} />
      <StockMoveDialog rows={rows} facilities={facilities} open={moveOpen} onOpenChange={setMoveOpen} />
    </div>
  )
}
