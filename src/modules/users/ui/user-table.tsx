'use client'

import { CardLabels } from '@/components/table-cards'
import { toolbarSelect } from '@/components/list/toolbar-style'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { useMemo, useState } from 'react'
import { useTableFilter } from '@/components/list/table-filter'
import { FormDialog } from '@/components/form-dialog'
import { RowActions, RowDeleteButton, RowEditButton } from '@/components/row-actions'
import { OptionSelect } from '@/components/option-select'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import type { UserRow } from '../server/users/queries'
import { EffectiveAccessCard } from './effective-access-card'
import { PermissionGrid } from './permission-grid'
import { deleteUser } from '../server/users/actions'
import { UserForm } from './user-form'

type RoleOption = { id: string; name: string; permissions: UserRow['permissions']; isSystem: boolean }

export function UserTable({
  users,
  roles,
  facilities,
  currentUserId,
  canManage,
  employeeNames,
}: {
  users: UserRow[]
  /** Tên hồ sơ nhân viên theo mã tài khoản. */
  employeeNames: Record<string, string>
  currentUserId: string
  /** Chỉ admin được sửa, khoá, xoá người dùng; người khác chỉ xem. */
  canManage: boolean
  roles: RoleOption[]
  facilities: { id: string; name: string }[]
}) {
  const roleNames = roles.map((r) => r.name)
  const [editing, setEditing] = useState<UserRow | null>(null)
  const [viewing, setViewing] = useState<UserRow | null>(null)
  const [deleting, setDeleting] = useState<UserRow | null>(null)
  const router = useRouter()
  const remove = async (u: UserRow) => {
    const r = await deleteUser(u.id)
    setDeleting(null)
    if (!r.ok) toast.error(r.error)
    else {
      toast.success('Đã xoá người dùng')
      router.refresh()
    }
  }
  const [q, setQ] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const rows = useMemo(() => {
    const text = q.trim().toLowerCase()
    return users.filter(
      (u) =>
        (!text || u.fullName.toLowerCase().includes(text) || u.email.toLowerCase().includes(text)) &&
        (!role || (role === '__none' ? !u.roleNames.length : u.roleNames.includes(role))) &&
        (!status || (status === 'active') === u.isActive),
    )
  }, [users, q, role, status])

  const { filtered, controls } = useTableFilter(rows, [
    { id: 'name', label: 'Họ tên', value: (u) => u.fullName },
    { id: 'email', label: 'Email', value: (u) => u.email },
    { id: 'role', label: 'Vai trò', value: (u) => u.roleName },
    { id: 'facility', label: 'Cơ sở', value: (u) => (u.isAdmin ? 'Tất cả' : u.facilityNames.join(', ')) },
    { id: 'status', label: 'Trạng thái', value: (u) => (u.isActive ? 'Đang hoạt động' : 'Đã khoá') },
  ])
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Input
          aria-label="Tìm theo tên hoặc email"
          placeholder="Tìm tên hoặc email"
          className="w-64 max-md:w-full"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div data-filters className="contents">
          <OptionSelect
            ariaLabel="Lọc theo vai trò"
            className={toolbarSelect}
            value={role}
            onValueChange={setRole}
            options={[
              { value: '', label: 'Mọi vai trò' },
              { value: '__none', label: 'Không vai trò' },
              ...roleNames.map((n) => ({ value: n, label: n })),
            ]}
          />
          <OptionSelect
            ariaLabel="Lọc theo trạng thái"
            className={toolbarSelect}
            value={status}
            onValueChange={setStatus}
            options={[
              { value: '', label: 'Mọi trạng thái' },
              { value: 'active', label: 'Đang hoạt động' },
              { value: 'locked', label: 'Đã khoá' },
            ]}
          />
          {controls}
        </div>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
        <table data-cards className="w-full text-[13px]">
          <thead className="border-b border-border/70 text-left">
            <tr>
              {['Người dùng', 'Email', 'Vai trò', 'Cơ sở', 'Quyền', 'Telegram', 'Trạng thái', ''].map((h) => (
                <th key={h} className="px-3.5 py-2.5 text-[13px] font-medium text-muted-foreground">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((u) => (
              <tr
                key={u.id}
                data-record-href={`/users/${u.id}`}
                className="border-t transition-colors hover:bg-muted/30"
              >
                <td data-m="title" className="px-3.5 py-2.5">
                  <button type="button" className="block text-left" onClick={() => setViewing(u)}>
                    <span className="block font-medium hover:underline">{u.fullName}</span>
                  </button>
                </td>
                <td data-m="line" className="whitespace-nowrap px-3.5 py-2.5 text-muted-foreground">
                  {u.email}
                </td>
                <td data-m="meta" className="whitespace-nowrap px-3.5 py-2.5">
                  {u.roleNames.length ? (
                    <span className="flex flex-wrap gap-1">
                      {u.roleNames.map((n) => (
                        <Badge key={n} variant="secondary">
                          {n}
                        </Badge>
                      ))}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Không vai trò</span>
                  )}
                </td>
                <td data-m="meta" className="max-w-[16rem] truncate px-3.5 py-2.5" title={u.facilityNames.join(', ')}>
                  {u.isAdmin ? 'Tất cả' : u.facilityNames.join(', ') || '—'}
                  {u.isAdmin && <span className="lg:hidden"> cơ sở</span>}
                </td>
                <td data-m="meta" className="px-3.5 py-2.5 tabular-nums">
                  {u.isAdmin ? 'Tất cả' : u.permissions.length}
                  <span className="lg:hidden"> quyền</span>
                </td>
                <td
                  data-m={u.telegramUserId ? 'foot' : 'hide'}
                  className="whitespace-nowrap px-3.5 py-2.5 text-xs text-muted-foreground"
                >
                  {u.telegramUserId ? (u.telegramUsername ? `@${u.telegramUsername}` : `ID: ${u.telegramUserId}`) : '—'}
                </td>
                <td data-m="foot" className="whitespace-nowrap px-3.5 py-2.5">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden
                      className={`size-1.5 rounded-full ${u.isActive ? 'bg-emerald-500' : 'bg-muted-foreground/50'}`}
                    />
                    {u.isActive ? 'Đang hoạt động' : 'Đã khoá'}
                  </span>
                </td>
                <td data-m="tools" className="w-px whitespace-nowrap px-3.5 py-2.5">
                  {canManage && (
                    <RowActions>
                      <RowEditButton label={`Sửa ${u.fullName}`} onClick={() => setEditing(u)} />
                      {u.id !== currentUserId && (
                        <RowDeleteButton label={`Xoá ${u.fullName}`} onClick={() => setDeleting(u)} />
                      )}
                    </RowActions>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <CardLabels />
      </div>
      {editing && (
        <FormDialog
          title="Chỉnh sửa người dùng"
          description={editing.email}
          size="xl"
          open
          onOpenChange={(o) => !o && setEditing(null)}
        >
          <UserForm
            key={editing.id}
            facilities={facilities}
            roles={roles}
            user={editing}
            onSaved={() => setEditing(null)}
            canSandbox={editing.id !== currentUserId}
            employeeName={employeeNames[editing.id]}
          />
        </FormDialog>
      )}
      {viewing && (
        <FormDialog
          title={viewing.fullName}
          description={`${viewing.email} · ${viewing.roleName ?? 'Không vai trò'}`}
          size="xl"
          open
          onOpenChange={(o) => !o && setViewing(null)}
        >
          <div className="space-y-3">
            <EffectiveAccessCard
              isAdmin={viewing.isAdmin}
              allFacilities={viewing.allFacilities}
              facilityNames={viewing.facilityNames}
              permissions={viewing.permissions}
              telegramLinked={!!viewing.telegramUserId}
              employeeName={employeeNames[viewing.id] ?? null}
            />
            <PermissionGrid
              value={viewing.permissions}
              inherited={viewing.permissionSources}
              disabled={viewing.isAdmin}
              readOnly={!viewing.isAdmin}
              onChange={() => {}}
            />
          </div>
        </FormDialog>
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Xoá người dùng ${deleting?.fullName ?? ''}?`}
        description="Tài khoản đăng nhập bị xoá, không thể hoàn tác. Nếu chỉ muốn ngừng cho đăng nhập, hãy khoá tài khoản."
        confirmLabel="Xoá"
        destructive
        onConfirm={() => deleting && remove(deleting)}
      />
    </div>
  )
}
