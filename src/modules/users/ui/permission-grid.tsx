'use client'

import { DELETE_PERMISSION_OF, PERMISSION_GROUPS, PERMISSION_LABELS, type Permission } from '@/domain/access'

const SECTION_TITLE = { long_term: 'Khách dài hạn', short_term: 'Khách ngắn hạn', system: 'Hệ thống' } as const

/** Bảng quyền theo menu: cột Dùng và cột Xoá. Bỏ tick Dùng thì tự bỏ Xoá. */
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
  const has = (p: Permission) => (disabled && !readOnly) || value.includes(p)
  const locked = disabled || readOnly
  const setUse = (use: Permission, on: boolean) => {
    const del = DELETE_PERMISSION_OF[use as keyof typeof DELETE_PERMISSION_OF]
    const without = value.filter((p) => p !== use && p !== del)
    onChange(on ? [...without, use, ...(del && value.includes(del) ? [del] : [])] : without)
  }
  const setDelete = (del: Permission, on: boolean) =>
    onChange(on ? [...value.filter((p) => p !== del), del] : value.filter((p) => p !== del))

  return (
    <div className="overflow-hidden rounded-xl border border-border/80">
      <table className="w-full text-[13px]">
        <thead className="bg-muted/40 text-left text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">Trang</th>
            <th className="w-20 px-3 py-2 text-center font-medium">Dùng</th>
            <th className="w-20 px-3 py-2 text-center font-medium">Xoá</th>
          </tr>
        </thead>
        {PERMISSION_GROUPS.map((g) => (
          <tbody key={g.section} className="border-t border-border/60">
            <tr>
              <td colSpan={3} className="bg-muted/20 px-3 py-1.5 text-xs font-medium text-muted-foreground">
                {SECTION_TITLE[g.section]}
              </td>
            </tr>
            {g.items.map((use) => {
              const del = DELETE_PERMISSION_OF[use as keyof typeof DELETE_PERMISSION_OF]
              return (
                <tr key={use} className="border-t border-border/40">
                  <td className="px-3 py-2">{PERMISSION_LABELS[use]}</td>
                  <td className="px-3 py-2 text-center">
                    <input
                      type="checkbox"
                      aria-label={`${PERMISSION_LABELS[use]}: Dùng`}
                      className="size-4 accent-primary"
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
                        className="size-4 accent-primary"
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
  )
}
