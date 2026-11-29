'use client'

import { Pencil } from 'lucide-react'
import { useMemo, useState } from 'react'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { OptionSelect } from '@/components/option-select'
import { Input } from '@/components/ui/input'
import type { UserRow } from '../server/users/queries'
import { PermissionGrid } from './permission-grid'
import { UserForm } from './user-form'

type RoleOption = { id: string; name: string; permissions: UserRow['permissions']; isSystem: boolean }

export function UserTable({
  users,
  roles,
  facilities,
}: {
  users: UserRow[]
  roles: RoleOption[]
  facilities: { id: string; name: string }[]
}) {
  const roleNames = roles.map((r) => r.name)
  const [editing, setEditing] = useState<UserRow | null>(null)
  const [viewing, setViewing] = useState<UserRow | null>(null)
  const [q, setQ] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const rows = useMemo(() => {
    const text = q.trim().toLowerCase()
    return users.filter(
      (u) =>
        (!text || u.fullName.toLowerCase().includes(text) || u.email.toLowerCase().includes(text)) &&
        (!role || (role === '__none' ? !u.roleName : u.roleName === role)) &&
        (!status || (status === 'active') === u.isActive),
    )
  }, [users, q, role, status])

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Input
          aria-label="Tìm theo tên hoặc email"
          placeholder="Tìm tên hoặc email"
          className="w-64"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <OptionSelect
          ariaLabel="Lọc theo vai trò"
          className="w-44"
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
          className="w-44"
          value={status}
          onValueChange={setStatus}
          options={[
            { value: '', label: 'Mọi trạng thái' },
            { value: 'active', label: 'Đang hoạt động' },
            { value: 'locked', label: 'Đã khoá' },
          ]}
        />
      </div>
      <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
        <table className="w-full text-[13px]">
          <thead className="border-b border-border/70 text-left">
            <tr>
              {['', 'Họ tên', 'Email', 'Vai trò', 'Cơ sở', 'Số quyền', 'Trạng thái'].map((h) => (
                <th key={h} className="px-3.5 py-2.5 text-[13px] font-medium text-muted-foreground">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id} className="border-t">
                <td className="w-10 p-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Chỉnh sửa nhanh ${u.fullName}`}
                    title="Chỉnh sửa nhanh"
                    onClick={() => setEditing(u)}
                  >
                    <Pencil className="size-4" />
                  </Button>
                </td>
                <td className="p-2">
                  <button type="button" className="underline" onClick={() => setViewing(u)}>
                    {u.fullName}
                  </button>
                </td>
                <td className="p-2">{u.email}</td>
                <td className="p-2">
                  {u.roleName ?? 'Không vai trò'}
                  {u.roleModified && <span className="ml-1 text-xs text-muted-foreground">(đã chỉnh)</span>}
                </td>
                <td className="p-2">{u.isAdmin ? 'Tất cả' : u.facilityNames.join(', ') || '—'}</td>
                <td className="p-2 tabular-nums">{u.isAdmin ? 'Tất cả' : u.permissions.length}</td>
                <td className="p-2">{u.isActive ? 'Đang hoạt động' : 'Đã khoá'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <FormDialog
          title="Chỉnh sửa người dùng"
          description={editing.email}
          open
          onOpenChange={(o) => !o && setEditing(null)}
        >
          <UserForm
            key={editing.id}
            facilities={facilities}
            roles={roles}
            user={editing}
            onSaved={() => setEditing(null)}
          />
        </FormDialog>
      )}
      {viewing && (
        <FormDialog
          title={viewing.fullName}
          description={`${viewing.email} · ${viewing.roleName ?? 'Không vai trò'}`}
          open
          onOpenChange={(o) => !o && setViewing(null)}
        >
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Cơ sở: {viewing.isAdmin ? 'Tất cả cơ sở' : viewing.facilityNames.join(', ') || '—'}
            </p>
            <PermissionGrid
              value={viewing.permissions}
              disabled={viewing.isAdmin}
              readOnly={!viewing.isAdmin}
              onChange={() => {}}
            />
          </div>
        </FormDialog>
      )}
    </div>
  )
}
