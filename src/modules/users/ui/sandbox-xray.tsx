'use client'

import { useState, type RefObject } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { PERMISSION_CATALOG, PERMISSION_LABELS, type AccessCheckKind, type AccessTraceEntry } from '@/domain/access'

type Row = AccessTraceEntry & { count: number; runId: string; at: number }

const VERB: Record<AccessCheckKind, string> = { view: 'Xem', do: 'Thêm, sửa', delete: 'Xoá' }
const ACTIONS = new Set<string>(PERMISSION_CATALOG.filter((c) => c.kind === 'action').map((c) => c.id))

/** Việc đang được hỏi, viết như người dùng nói: "Duyệt chi", "Xem khách hàng", "Xoá phòng". */
function task(row: Row) {
  const label = PERMISSION_LABELS[row.permission]
  if (ACTIONS.has(row.permission)) return label
  return `${VERB[row.kind]} ${label.replace(/^(Xem|Xoá) /, '').toLocaleLowerCase('vi')}`
}

/**
 * "Soi quyền" (nút "Bị chặn gì?"): những việc tài khoản đang xem thử vừa bị chặn. "Cho thử" thêm đúng phần thiếu vào
 * bản chỉnh tạm, không lưu vào hồ sơ. Chỉ gồm lần kiểm của máy chủ đang trả lời.
 */
export function SandboxXray({
  anchor,
  facilities,
  disabled,
  canGrant,
  onGrant,
}: {
  anchor: RefObject<HTMLDivElement | null>
  facilities: { id: string; name: string }[]
  disabled: boolean
  /** Đích là quản trị viên thì không chỉnh tạm được. */
  canGrant: boolean
  onGrant: (entry: AccessTraceEntry) => void
}) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState(false)

  const load = async () => {
    setError(false)
    try {
      const r = await fetch('/api/sandbox/xray', { cache: 'no-store' })
      if (!r.ok) return setError(true)
      setRows((await r.json()) as Row[])
    } catch {
      setError(true)
    }
  }
  const facilityName = (id: string) => facilities.find((f) => f.id === id)?.name ?? 'khác'
  const reason = (row: Row) => {
    if (row.reason !== 'out_of_scope') return 'Chưa được cấp quyền này'
    if (row.facilityId === null) return 'Không phụ trách các khoản chung của công ty'
    return row.facilityId ? `Không phụ trách cơ sở ${facilityName(row.facilityId)}` : 'Ngoài cơ sở được phụ trách'
  }
  // Máy chủ ghi theo từng cơ sở; hai dòng đọc giống hệt nhau thì chỉ hiện một.
  const unique = (list: Row[], key: (row: Row) => string) => [...new Map(list.map((r) => [key(r), r])).values()]
  const blocked = unique(rows?.filter((r) => !r.allowed) ?? [], (r) => `${task(r)}|${reason(r)}`)
  const allowed = unique(rows?.filter((r) => r.allowed) ?? [], task)

  return (
    <Popover onOpenChange={(open) => open && void load()}>
      <PopoverTrigger className="h-8 whitespace-nowrap rounded-lg border border-amber-500/60 bg-card px-2.5 text-xs font-medium">
        Bị chặn gì?
      </PopoverTrigger>
      <PopoverContent
        anchor={anchor}
        side="bottom"
        align="center"
        sideOffset={6}
        className="max-h-[min(70vh,38rem)] w-[min(30rem,calc(100vw-1rem))] gap-0 overflow-hidden p-0"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border/70 px-4 py-3">
          <div>
            <p className="text-sm font-semibold">Tài khoản này không làm được gì?</p>
            <p className="text-xs text-muted-foreground">Ghi từ các trang bạn vừa mở khi xem thử.</p>
          </div>
          <button type="button" onClick={load} className="h-7 shrink-0 rounded-lg border border-border px-2.5 text-xs">
            Tải lại
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {error && <p className="p-4 text-sm text-destructive">Không tải được. Bấm Tải lại.</p>}
          {rows && blocked.length === 0 && (
            <p className="p-4 text-sm text-muted-foreground">
              Chưa thấy việc nào bị chặn. Mở trang cần kiểm tra rồi bấm Tải lại.
            </p>
          )}
          <ul className="divide-y divide-border/60">
            {blocked.map((row) => (
              <li key={`${task(row)}|${reason(row)}`} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="min-w-0">
                  <span className="block text-sm font-medium">
                    <span aria-hidden className="mr-1.5 text-destructive">
                      ✕
                    </span>
                    {task(row)}
                  </span>
                  <span className="block text-xs text-muted-foreground">{reason(row)}</span>
                </span>
                {canGrant && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onGrant(row)}
                    className="h-8 shrink-0 whitespace-nowrap rounded-lg border border-primary/50 px-3 text-xs font-medium text-primary disabled:opacity-50"
                  >
                    Cho thử
                  </button>
                )}
              </li>
            ))}
          </ul>
          {allowed.length > 0 && (
            <details className="border-t border-border/60 px-4 py-2.5">
              <summary className="cursor-pointer text-[13px] text-muted-foreground">
                Đang làm được ({allowed.length})
              </summary>
              <ul className="mt-1.5 space-y-1">
                {allowed.map((row) => (
                  <li key={task(row)} className="text-[13px]">
                    ✓ {task(row)}
                    {row.sources.length > 0 && (
                      <span className="text-muted-foreground">, từ {row.sources.join(', ')}</span>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
        <p className="border-t border-border/70 bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
          “Cho thử” chỉ để xem giao diện đổi ra sao, không lưu. Muốn cấp thật thì sửa ở trang Người dùng. Danh sách có
          thể thiếu: không thấy ở đây chưa chắc là được phép.
        </p>
      </PopoverContent>
    </Popover>
  )
}
