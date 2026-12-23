'use client'

import { useState } from 'react'
import { useTableFilter } from '@/components/list/table-filter'
import { cn } from '@/lib/utils'
import {
  DELETE_PERMISSION_OF,
  PERMISSION_DESCRIPTIONS,
  PERMISSION_GROUPS,
  PERMISSION_LABELS,
  VIEW_PERMISSION_OF,
  type Permission,
} from '@/domain/access'

/** Bảng quyền theo menu: cột Xem, Sửa và Xoá. Sửa đã gồm Xem; Xoá cần có Sửa (bỏ tick Sửa thì tự bỏ Xoá). */
export function PermissionGrid({
  value,
  onChange,
  disabled = false,
  readOnly = false,
  inherited,
}: {
  value: Permission[]
  onChange: (next: Permission[]) => void
  /** Khoá mọi ô nhưng vẫn hiện đúng quyền đang có (khác `disabled`: hiện tất cả đã tick). */
  readOnly?: boolean
  disabled?: boolean
  /**
   * Quyền đến từ nguồn khác ngoài ô tick này (vai trò đang gắn): hiện đã tick, khoá, kèm nhãn nguồn.
   * Quyền cấp riêng (`value`) vẫn sửa được ở các ô còn lại.
   */
  inherited?: Readonly<Record<string, string[]>>
}) {
  const permissionRows = PERMISSION_GROUPS.flatMap((group) =>
    group.items.map((permission) => ({ group: group.label, permission })),
  )
  const { filtered, controls, active } = useTableFilter(permissionRows, [
    { id: 'page', label: 'Trang', value: (row) => PERMISSION_LABELS[row.permission] },
    { id: 'group', label: 'Nhóm', value: (row) => row.group },
  ])
  const [onlyGranted, setOnlyGranted] = useState(false)
  const fromSource = (p: Permission) => !!inherited?.[p]?.length
  const has = (p: Permission) => (disabled && !readOnly) || value.includes(p) || fromSource(p)
  /** Nhãn nguồn của một trang: gộp nguồn của quyền Sửa, Xem, Xoá. */
  const sourcesOf = (use: Permission): string[] => {
    if (!inherited) return []
    const view = VIEW_PERMISSION_OF[use as keyof typeof VIEW_PERMISSION_OF]
    const del = DELETE_PERMISSION_OF[use as keyof typeof DELETE_PERMISSION_OF]
    return [...new Set([use, view, del].flatMap((p) => (p ? (inherited[p] ?? []) : [])))]
  }
  /** Trang có ít nhất một quyền Xem, Sửa hoặc Xoá được cấp. */
  const granted = (use: Permission) => {
    const view = VIEW_PERMISSION_OF[use as keyof typeof VIEW_PERMISSION_OF]
    const del = DELETE_PERMISSION_OF[use as keyof typeof DELETE_PERMISSION_OF]
    return has(use) || (!!view && has(view)) || (!!del && has(del))
  }
  const visible = new Set(
    filtered.filter((row) => !onlyGranted || granted(row.permission)).map((row) => row.permission),
  )
  const grantedCount = permissionRows.filter((row) => granted(row.permission)).length
  const locked = disabled || readOnly
  const setUse = (use: Permission, on: boolean) => {
    const del = DELETE_PERMISSION_OF[use as keyof typeof DELETE_PERMISSION_OF]
    const view = VIEW_PERMISSION_OF[use as keyof typeof VIEW_PERMISSION_OF]
    // Sửa đã gồm Xem nên bỏ quyền Xem riêng; bỏ Sửa thì bỏ cả Xoá.
    const without = value.filter((p) => p !== use && p !== del && p !== view)
    onChange(on ? [...without, use, ...(del && value.includes(del) ? [del] : [])] : without)
  }
  const setView = (view: Permission, on: boolean) =>
    onChange(on ? [...value.filter((p) => p !== view), view] : value.filter((p) => p !== view))
  const setDelete = (del: Permission, on: boolean) =>
    onChange(on ? [...value.filter((p) => p !== del), del] : value.filter((p) => p !== del))

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {controls}
        <label className="flex cursor-pointer items-center gap-2 text-[13px]">
          <input type="checkbox" checked={onlyGranted} onChange={(e) => setOnlyGranted(e.target.checked)} />
          Chỉ hiện trang đã có quyền
        </label>
        <span className="ml-auto rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
          {disabled && !readOnly
            ? 'Quản trị viên: tất cả quyền'
            : `Đã cấp ${grantedCount}/${permissionRows.length} trang`}
        </span>
      </div>
      {onlyGranted && visible.size === 0 && (
        <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">
          Chưa có trang nào được cấp quyền.
        </p>
      )}
      {active && <p className="text-xs text-muted-foreground">Các quyền đang ẩn vẫn được giữ khi lưu.</p>}
      <div className="overflow-clip rounded-xl border border-border/80">
        <table className="w-full text-[13px]">
          <thead className="sticky top-0 z-10 bg-muted text-left text-foreground/80 shadow-[0_1px_0_var(--border)]">
            <tr>
              <th className="px-3 py-2 text-[13px] font-semibold">Trang</th>
              <th className="w-20 px-3 py-2 text-center text-[13px] font-semibold">Xem</th>
              <th className="w-20 px-3 py-2 text-center text-[13px] font-semibold">Sửa</th>
              <th className="w-20 px-3 py-2 text-center text-[13px] font-semibold">Xoá</th>
            </tr>
          </thead>
          {PERMISSION_GROUPS.filter((g) => g.items.some((item) => visible.has(item))).map((g) => (
            <tbody key={g.section} className="border-t border-border/60">
              <tr>
                <td
                  colSpan={4}
                  className="border-l-4 border-primary bg-primary/10 px-3 py-2 text-[13px] font-semibold text-foreground"
                >
                  {g.label}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {g.items.filter(granted).length}/{g.items.length} trang có quyền
                  </span>
                </td>
              </tr>
              {g.items
                .filter((item) => visible.has(item))
                .map((use) => {
                  const del = DELETE_PERMISSION_OF[use as keyof typeof DELETE_PERMISSION_OF]
                  const view = VIEW_PERMISSION_OF[use as keyof typeof VIEW_PERMISSION_OF]
                  return (
                    <tr
                      key={use}
                      className={cn(
                        'border-t border-border/40 transition-colors hover:bg-muted/40',
                        granted(use) && 'bg-primary/5',
                      )}
                    >
                      <td className="px-3 py-2">
                        <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                          {PERMISSION_LABELS[use]}
                          {granted(use) && (
                            <span className="rounded-full bg-primary/15 px-1.5 py-px text-[11px] font-medium text-primary">
                              Đã cấp
                            </span>
                          )}
                          {sourcesOf(use).map((source) => (
                            <span
                              key={source}
                              className="rounded-full border border-border bg-muted px-1.5 py-px text-[11px] font-normal text-muted-foreground"
                            >
                              {source}
                            </span>
                          ))}
                        </span>
                        <span className="mt-0.5 block max-w-3xl text-xs leading-snug text-muted-foreground">
                          {PERMISSION_DESCRIPTIONS[use]}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-center">
                        {view ? (
                          <input
                            type="checkbox"
                            aria-label={`${PERMISSION_LABELS[use]}: Xem`}
                            title={view ? PERMISSION_DESCRIPTIONS[view] : undefined}
                            checked={has(view) || has(use)}
                            disabled={locked || has(use) || fromSource(view)}
                            onChange={(e) => setView(view, e.target.checked)}
                          />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          aria-label={`${PERMISSION_LABELS[use]}: Sửa`}
                          title={PERMISSION_DESCRIPTIONS[use]}
                          checked={has(use)}
                          disabled={locked || fromSource(use)}
                          onChange={(e) => setUse(use, e.target.checked)}
                        />
                      </td>
                      <td className="px-3 py-2 text-center">
                        {del ? (
                          <input
                            type="checkbox"
                            aria-label={`${PERMISSION_LABELS[use]}: Xoá`}
                            title={PERMISSION_DESCRIPTIONS[del]}

                            checked={has(del)}
                            disabled={locked || !has(use) || fromSource(del)}
                            onChange={(e) => setDelete(del, e.target.checked)}
                          />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  )
}
