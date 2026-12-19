'use client'

import { useTableFilter } from '@/components/list/table-filter'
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
}: {
  value: Permission[]
  onChange: (next: Permission[]) => void
  /** Khoá mọi ô nhưng vẫn hiện đúng quyền đang có (khác `disabled`: hiện tất cả đã tick). */
  readOnly?: boolean
  disabled?: boolean
}) {
  const permissionRows = PERMISSION_GROUPS.flatMap((group) =>
    group.items.map((permission) => ({ group: group.label, permission })),
  )
  const { filtered, controls, active } = useTableFilter(permissionRows, [
    { id: 'page', label: 'Trang', value: (row) => PERMISSION_LABELS[row.permission] },
    { id: 'group', label: 'Nhóm', value: (row) => row.group },
  ])
  const visible = new Set(filtered.map((row) => row.permission))
  const has = (p: Permission) => (disabled && !readOnly) || value.includes(p)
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
      {controls}
      {active && <p className="text-xs text-muted-foreground">Các quyền đang ẩn vẫn được giữ khi lưu.</p>}
      <div className="overflow-hidden rounded-xl border border-border/80">
        <table className="w-full text-[13px]">
          <thead className="bg-muted/40 text-left text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Trang</th>
              <th className="w-20 px-3 py-2 text-center font-medium">Xem</th>
              <th className="w-20 px-3 py-2 text-center font-medium">Sửa</th>
              <th className="w-20 px-3 py-2 text-center font-medium">Xoá</th>
            </tr>
          </thead>
          {PERMISSION_GROUPS.filter((g) => g.items.some((item) => visible.has(item))).map((g) => (
            <tbody key={g.section} className="border-t border-border/60">
              <tr>
                <td colSpan={4} className="bg-muted/20 px-3 py-1.5 text-xs font-medium text-muted-foreground">
                  {g.label}
                </td>
              </tr>
              {g.items
                .filter((item) => visible.has(item))
                .map((use) => {
                  const del = DELETE_PERMISSION_OF[use as keyof typeof DELETE_PERMISSION_OF]
                  const view = VIEW_PERMISSION_OF[use as keyof typeof VIEW_PERMISSION_OF]
                  return (
                    <tr key={use} className="border-t border-border/40">
                      <td className="px-3 py-2">
                        <span className="block">{PERMISSION_LABELS[use]}</span>
                        <span className="mt-0.5 block max-w-prose text-xs text-muted-foreground">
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
                            disabled={locked || value.includes(use)}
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
                          disabled={locked}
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
                            disabled={locked || !value.includes(use)}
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
