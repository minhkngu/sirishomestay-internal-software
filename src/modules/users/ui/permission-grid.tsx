'use client'

import { useId, useState } from 'react'
import { useTableFilter } from '@/components/list/table-filter'
import { cn } from '@/lib/utils'
import {
  PERMISSION_CATALOG,
  PERMISSION_DESCRIPTIONS,
  PERMISSION_GROUPS,
  pageLevelOf,
  type CatalogItem,
  type PageAccessLevel,
  type Permission,
} from '@/domain/access'
import { atLeast, LEVEL_LABELS, levelChoices, setOwnLevel } from '../domain/permission-matrix'

const groupLabel = (section: CatalogItem['section']) => PERMISSION_GROUPS.find((g) => g.section === section)!.label

/** Mô tả của mức đang chọn; chưa cấp thì mô tả quyền Sửa để biết cấp vào sẽ được gì. */
function describe(item: CatalogItem, level: PageAccessLevel): string {
  if (level === 'view' && item.viewPermission) return PERMISSION_DESCRIPTIONS[item.viewPermission]
  if (level === 'delete' && item.deletePermission) {
    return `${PERMISSION_DESCRIPTIONS[item.id]} ${PERMISSION_DESCRIPTIONS[item.deletePermission]}`
  }
  return PERMISSION_DESCRIPTIONS[item.id]
}

const chip = 'rounded-full border border-border bg-muted px-1.5 py-px text-[11px] font-normal text-muted-foreground'

/**
 * Ma trận phân quyền: khối Dữ liệu (mỗi trang một mức Không có, Chỉ xem, Sửa, Sửa & xoá) và khối Hành động
 * (công tắc riêng). Quyền từ vai trò hiện kèm tên vai trò và không hạ được ở đây. Khối Phạm vi cơ sở nằm ở form.
 */
export function PermissionGrid({
  value,
  onChange,
  disabled = false,
  readOnly = false,
  inherited,
}: {
  value: Permission[]
  onChange: (next: Permission[]) => void
  /** Khoá mọi ô nhưng vẫn hiện đúng quyền đang có (khác `disabled`: hiện tất cả ở mức cao nhất). */
  readOnly?: boolean
  disabled?: boolean
  /** Quyền đến từ vai trò đang gắn. Quyền cấp riêng (`value`) chỉ thêm lên trên mức của vai trò. */
  inherited?: Readonly<Record<string, string[]>>
}) {
  const name = useId()
  const full = disabled && !readOnly
  const locked = disabled || readOnly
  const fromRoles = Object.keys(inherited ?? {}).filter((p) => inherited![p]?.length) as Permission[]
  const roleSet = new Set(fromRoles)
  const effective = new Set<Permission>([...value, ...fromRoles])
  const topLevel = (item: CatalogItem): PageAccessLevel => (item.deletePermission ? 'delete' : 'edit')
  const levelOf = (item: CatalogItem) => (full ? topLevel(item) : pageLevelOf(effective, item.id))
  const sourcesOf = (item: CatalogItem) => [
    ...new Set([item.id, item.viewPermission, item.deletePermission].flatMap((p) => (p ? (inherited?.[p] ?? []) : []))),
  ]

  // Mục tương thích chỉ hiện khi đang được cấp, để thấy và gỡ được.
  const dataItems = PERMISSION_CATALOG.filter(
    (i) => i.kind === 'data' || (i.kind === 'compat' && levelOf(i) !== 'none'),
  )
  const actionItems = PERMISSION_CATALOG.filter((i) => i.kind === 'action')
  const { filtered, controls, active } = useTableFilter(dataItems, [
    { id: 'page', label: 'Trang', value: (item) => item.label },
    { id: 'group', label: 'Nhóm', value: (item) => groupLabel(item.section) },
  ])
  const [onlyGranted, setOnlyGranted] = useState(false)
  const visible = filtered.filter((item) => !onlyGranted || levelOf(item) !== 'none')
  const grantedCount = dataItems.filter((item) => levelOf(item) !== 'none').length

  const setLevel = (item: CatalogItem, level: PageAccessLevel) =>
    onChange(setOwnLevel(value, fromRoles, item.id, level))

  return (
    <div className="space-y-4">
      <section className="space-y-2" aria-label="Dữ liệu">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h3 className="text-sm font-semibold">Dữ liệu</h3>
          {controls}
          <label className="flex cursor-pointer items-center gap-2 text-[13px]">
            <input type="checkbox" checked={onlyGranted} onChange={(e) => setOnlyGranted(e.target.checked)} />
            Chỉ hiện trang đã có quyền
          </label>
          <span className="ml-auto rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
            {full ? 'Quản trị viên: tất cả quyền' : `Đã cấp ${grantedCount}/${dataItems.length} trang`}
          </span>
        </div>
        {onlyGranted && visible.length === 0 && (
          <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">
            Chưa có trang nào được cấp quyền.
          </p>
        )}
        {active && <p className="text-xs text-muted-foreground">Các quyền đang ẩn vẫn được giữ khi lưu.</p>}
        <div className="overflow-clip rounded-xl border border-border/80 text-[13px]">
          {PERMISSION_GROUPS.map((g) => {
            const rows = visible.filter((item) => item.section === g.section)
            if (!rows.length) return null
            const inGroup = dataItems.filter((item) => item.section === g.section)
            return (
              <div key={g.section} className="border-t border-border/60 first:border-t-0">
                <p className="border-l-4 border-primary bg-primary/10 px-3 py-2 font-semibold text-foreground">
                  {g.label}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {inGroup.filter((item) => levelOf(item) !== 'none').length}/{inGroup.length} trang có quyền
                  </span>
                </p>
                {rows.map((item) => {
                  const level = levelOf(item)
                  const floor = full ? 'none' : pageLevelOf(roleSet, item.id)
                  const choices = full ? (['none', 'view', 'edit', 'delete'] as const) : levelChoices(item.id, level)
                  return (
                    <fieldset
                      key={item.id}
                      className={cn('border-t border-border/40 px-3 py-2', level !== 'none' && 'bg-primary/5')}
                    >
                      <legend className="sr-only">{item.label}</legend>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span aria-hidden className="flex items-center gap-2 text-sm font-semibold text-foreground">
                          {item.label}
                          {sourcesOf(item).map((source) => (
                            <span key={source} className={chip}>
                              {source}
                            </span>
                          ))}
                        </span>
                        <span className="flex flex-wrap gap-1">
                          {choices
                            .filter((l) => !full || l === topLevel(item))
                            .map((l) => (
                              <label
                                key={l}
                                className={cn(
                                  'flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs',
                                  level === l
                                    ? 'border-primary bg-primary/10 font-medium text-primary'
                                    : 'border-border text-muted-foreground',
                                  !atLeast(l, floor) && 'opacity-40',
                                )}
                              >
                                <input
                                  type="radio"
                                  name={`${name}-${item.id}`}
                                  aria-label={`${item.label}: ${LEVEL_LABELS[l]}`}
                                  checked={level === l}
                                  disabled={locked || !atLeast(l, floor)}
                                  onChange={() => setLevel(item, l)}
                                />
                                {LEVEL_LABELS[l]}
                              </label>
                            ))}
                        </span>
                      </div>
                      <p className="mt-0.5 max-w-3xl text-xs leading-snug text-muted-foreground">
                        {describe(item, level)}
                      </p>
                    </fieldset>
                  )
                })}
              </div>
            )
          })}
        </div>
      </section>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Hành động</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {actionItems.map((item) => {
            const on = full || effective.has(item.id)
            return (
              <label
                key={item.id}
                className={cn(
                  'flex items-start gap-2 rounded-lg border px-3 py-2',
                  on ? 'border-primary/40 bg-primary/5' : 'border-border/80',
                )}
              >
                <input
                  type="checkbox"
                  className="mt-1"
                  aria-label={item.label}
                  checked={on}
                  disabled={locked || roleSet.has(item.id)}
                  onChange={(e) => setLevel(item, e.target.checked ? 'edit' : 'none')}
                />
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                    {item.label}
                    {sourcesOf(item).map((source) => (
                      <span key={source} className={chip}>
                        {source}
                      </span>
                    ))}
                  </span>
                  <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                    {PERMISSION_DESCRIPTIONS[item.id]}
                  </span>
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>
    </div>
  )
}
