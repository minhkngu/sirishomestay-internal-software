'use client'

import { useMemo, useRef, useState } from 'react'
import { CaretDownIcon as ChevronDown } from '@phosphor-icons/react/ssr'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { OptionSelect } from '@/components/option-select'
import { Badge } from '@/components/ui/badge'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { Permission } from '@/domain/access'
import type { UserRow } from '../server/users/queries'
import { grantFromTrace } from '../domain/permission-matrix'
import { exitSandbox, startSandbox } from '../server/sandbox/actions'
import { PermissionGrid } from './permission-grid'
import { SandboxXray } from './sandbox-xray'

type Override = { permissions: Permission[]; facilityIds: string[]; allFacilities?: boolean }

/** Quyền và cơ sở đang áp dụng khi xem thử (đã gồm phần chỉnh tạm). */
export type SandboxCurrent = {
  userId: string
  permissions: Permission[]
  facilityIds: string[]
  allFacilities: boolean
}

function sameSet(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((x) => b.includes(x))
}

/**
 * Thanh xem thử quyền hiện ở mọi trang khi quản trị viên đang xem như tài khoản khác: ô chọn tài khoản,
 * ô chỉnh tạm quyền (vai trò mẫu, cơ sở, bảng quyền mặc định) và nút Thoát. Đổi gì cũng áp dụng ngay, ở nguyên trang đang xem.
 */
export function SandboxBanner({
  current,
  users,
  roles,
  facilities,
}: {
  current: SandboxCurrent
  users: UserRow[]
  roles: { id: string; name: string; permissions: Permission[] }[]
  facilities: { id: string; name: string }[]
}) {
  const router = useRouter()
  const [permissions, setPermissions] = useState<Permission[]>(current.permissions)
  const [facilityIds, setFacilityIds] = useState<string[]>(current.facilityIds)
  const [allFacilities, setAllFacilities] = useState(current.allFacilities)
  const [busy, setBusy] = useState(false)
  // Chỉ kết quả của lần gọi mới nhất được tính, tránh lần gọi chậm ghi đè lần gọi sau.
  const seq = useRef(0)
  const barRef = useRef<HTMLDivElement>(null)

  const target = useMemo(() => users.find((u) => u.id === current.userId) ?? null, [users, current.userId])
  const locked = !target || target.isAdmin
  /** Cơ sở thấy được của một tài khoản: người có phạm vi tất cả cơ sở thấy mọi cơ sở đang có. */
  const scopeOf = (u: UserRow) => (u.allFacilities ? facilities.map((f) => f.id) : u.facilityIds)
  const modified = !!target && (!sameSet(permissions, target.permissions) || !sameSet(facilityIds, scopeOf(target)))

  const run = async (userId: string, override?: Override, onFail?: () => void): Promise<boolean> => {
    const mine = ++seq.current
    setBusy(true)
    const r = await startSandbox({ targetUserId: userId, ...override })
    if (mine !== seq.current) return false
    setBusy(false)
    if (!r.ok) {
      toast.error(r.error)
      onFail?.()
      return false
    }
    // Đang đứng ở trang "Không tìm thấy" (bị chặn quyền) thì router.refresh không dựng lại được:
    // ranh giới notFound của Next chỉ xoá khi đổi đường dẫn.
    if (document.querySelector('[data-not-found]')) window.location.reload()
    else router.refresh()
    return true
  }

  const apply = (next: Override) => {
    if (!target) return
    const before = { permissions, facilityIds, allFacilities }
    // Không đổi danh sách cơ sở thì giữ nguyên phạm vi tất cả cơ sở đang có.
    const all = next.allFacilities ?? (sameSet(next.facilityIds, facilityIds) && allFacilities)
    setPermissions(next.permissions)
    setFacilityIds(next.facilityIds)
    setAllFacilities(all)
    void run(target.id, { ...next, allFacilities: all }, () => {
      setPermissions(before.permissions)
      setFacilityIds(before.facilityIds)
      setAllFacilities(before.allFacilities)
    })
  }

  const pick = (id: string) => {
    if (!id || id === current.userId) return
    const u = users.find((x) => x.id === id)
    if (u) {
      setPermissions(u.permissions)
      setFacilityIds(scopeOf(u))
      setAllFacilities(u.allFacilities)
    }
    void run(id)
  }

  const reset = async () => {
    if (!target) return
    if (!(await run(target.id))) return
    setPermissions(target.permissions)
    setFacilityIds(scopeOf(target))
    setAllFacilities(target.allFacilities)
  }

  const leave = async () => {
    const r = await exitSandbox()
    if (!r.ok) return toast.error(r.error)
    router.refresh()
  }

  return (
    <div
      ref={barRef}
      role="status"
      data-sandbox-banner
      className="fixed left-1/2 top-2 z-[60] flex max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-2xl border border-amber-400 bg-amber-100 px-3 py-1.5 text-xs text-amber-950 shadow-md"
    >
      <span className="whitespace-nowrap font-medium">Xem thử:</span>
      <div className="w-56 max-md:w-40">
        <OptionSelect
          ariaLabel="Xem như tài khoản"
          value={current.userId}
          onValueChange={pick}
          disabled={busy}
          menuClassName="max-h-80"
          className="data-[size=default]:h-8 bg-card text-xs"
          options={users.map((u) => ({
            value: u.id,
            label: `${u.fullName} · ${u.roleName ?? (u.isAdmin ? 'Quản trị viên' : 'Không vai trò')}`,
          }))}
        />
      </div>
      <Popover>
        <PopoverTrigger
          className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-amber-500/60 bg-card px-2.5 text-xs font-medium"
          aria-label="Chỉnh tạm quyền"
        >
          Quyền
          {modified && <Badge variant="secondary">đã chỉnh</Badge>}
          <ChevronDown className="size-3.5" />
        </PopoverTrigger>
        <PopoverContent
          anchor={barRef}
          side="bottom"
          align="center"
          sideOffset={6}
          className="max-h-[min(75vh,42rem)] w-[min(46rem,calc(100vw-1rem))] gap-0 overflow-hidden p-0"
        >
          {target?.isAdmin ? (
            <p className="p-3 text-sm">Quản trị viên luôn có toàn quyền ở mọi cơ sở nên không chỉnh tạm được.</p>
          ) : (
            <>
              <div className="space-y-2.5 border-b border-border/70 p-3">
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs font-medium text-muted-foreground">
                    Áp dụng quyền theo vai trò
                    <OptionSelect
                      ariaLabel="Áp dụng quyền theo vai trò"
                      placeholder="Chọn vai trò…"
                      value=""
                      onValueChange={(id) => {
                        const role = roles.find((r) => r.id === id)
                        if (role) apply({ permissions: role.permissions, facilityIds })
                      }}
                      disabled={busy || locked}
                      menuClassName="max-h-72"
                      className="data-[size=default]:h-8 text-[13px] text-foreground"
                      options={roles.map((r) => ({ value: r.id, label: r.name }))}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={busy || !modified}
                    onClick={reset}
                    className="h-8 rounded-lg border border-border px-3 text-[13px] font-medium disabled:opacity-50"
                  >
                    Về quyền gốc
                  </button>
                </div>
                <fieldset className="flex flex-wrap items-center gap-1.5">
                  <legend className="sr-only">Cơ sở được cấp</legend>
                  <span aria-hidden className="mr-1 text-xs font-medium text-muted-foreground">
                    Cơ sở
                  </span>
                  {facilities.map((f) => {
                    const on = facilityIds.includes(f.id)
                    return (
                      <button
                        key={f.id}
                        type="button"
                        aria-pressed={on}
                        disabled={busy}
                        onClick={() =>
                          apply({
                            permissions,
                            facilityIds: on ? facilityIds.filter((x) => x !== f.id) : [...facilityIds, f.id],
                          })
                        }
                        className={
                          on
                            ? 'h-7 rounded-full border border-primary bg-primary/10 px-3 text-xs font-medium text-primary'
                            : 'h-7 rounded-full border border-border px-3 text-xs text-muted-foreground'
                        }
                      >
                        {f.name}
                      </button>
                    )
                  })}
                </fieldset>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
                <div className="pt-3">
                  <PermissionGrid
                    value={permissions}
                    onChange={(next) => apply({ permissions: next, facilityIds })}
                    readOnly={busy}
                  />
                </div>
              </div>
              <p className="border-t border-border/70 bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground">
                Đổi là áp dụng ngay, không lưu vào hồ sơ người dùng. Thao tác vẫn chạy thật nhưng mỗi lần đều bị huỷ,
                không gửi Telegram; không dùng để thử chuỗi nhiều bước.
              </p>
            </>
          )}
        </PopoverContent>
      </Popover>
      <SandboxXray
        anchor={barRef}
        facilities={facilities}
        disabled={busy}
        canGrant={!locked}
        onGrant={(entry) =>
          apply(
            grantFromTrace(
              { permissions, facilityIds },
              entry,
              facilities.map((f) => f.id),
            ),
          )
        }
      />
      <button
        type="button"
        onClick={leave}
        className="h-8 whitespace-nowrap rounded-lg bg-amber-900 px-3 text-xs font-medium text-amber-50"
      >
        Thoát
      </button>
    </div>
  )
}
