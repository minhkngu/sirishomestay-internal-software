'use client'

import { CardLabels } from '@/components/table-cards'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { useTableFilter } from '@/components/list/table-filter'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { RowActions, RowDeleteButton, RowEditButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import type { RoleRow } from '../server/roles/service'
import { deleteRoleAction } from '../server/roles/actions'
import { RoleDialog } from './role-dialog'

export function RoleTable({ roles }: { roles: RoleRow[] }) {
  const router = useRouter()
  const [editing, setEditing] = useState<RoleRow | 'new' | null>(null)
  const [deleting, setDeleting] = useState<RoleRow | null>(null)
  const [pending, start] = useTransition()

  const { filtered, controls } = useTableFilter(roles, [
    { id: 'name', label: 'Vai trò', value: (role) => role.name },
    { id: 'users', label: 'Số người', type: 'number', value: (role) => role.userCount },
    {
      id: 'permissions',
      label: 'Số quyền',
      type: 'number',
      value: (role) => (role.isSystem ? null : role.permissions.length),
    },
  ])
  const remove = (role: RoleRow) =>
    start(async () => {
      const r = await deleteRoleAction(role.id)
      setDeleting(null)
      if (!r.ok) toast.error(r.error)
      else {
        toast.success('Đã xoá vai trò')
        router.refresh()
      }
    })

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        {controls}
        <Button onClick={() => setEditing('new')}>Thêm vai trò</Button>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
        <table data-cards className="w-full text-[13px]">
          <thead className="border-b border-border/70 text-left">
            <tr>
              <th className="px-3.5 py-2.5 font-medium text-muted-foreground">Vai trò</th>
              <th className="px-3.5 py-2.5 font-medium text-muted-foreground">Số quyền</th>
              <th className="px-3.5 py-2.5 font-medium text-muted-foreground">Số người</th>
              <th className="w-40 px-3.5 py-2.5" aria-label="Thao tác" />
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id} className="border-t border-border/60">
                <td data-m="title" className="px-3.5 py-2.5 font-medium">
                  {r.name}
                  {r.isSystem && <span className="ml-2 text-xs font-normal text-muted-foreground">Hệ thống</span>}
                </td>
                <td data-m="foot" className="px-3.5 py-2.5 tabular-nums">
                  {r.isSystem ? 'Tất cả' : r.permissions.length}
                  <span className="lg:hidden"> quyền</span>
                </td>
                <td data-m="foot" className="px-3.5 py-2.5 tabular-nums">
                  {r.userCount}
                  <span className="lg:hidden"> người</span>
                </td>
                <td data-m="tools" className="px-3.5 py-2.5">
                  <RowActions>
                    <RowEditButton
                      label={`${r.isSystem ? 'Xem' : 'Sửa'} vai trò ${r.name}`}
                      tooltip={r.isSystem ? 'Xem' : 'Sửa'}
                      onClick={() => setEditing(r)}
                    />
                    {!r.isSystem && (
                      <RowDeleteButton
                        label={`Xoá vai trò ${r.name}`}
                        disabled={pending}
                        onClick={() => setDeleting(r)}
                      />
                    )}
                  </RowActions>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <CardLabels />
      </div>
      {editing && (
        <RoleDialog
          key={editing === 'new' ? 'new' : editing.id}
          role={editing === 'new' ? undefined : editing}
          open
          onOpenChange={(o) => !o && setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Xoá vai trò ${deleting?.name ?? ''}?`}
        description={`${deleting?.userCount ? `${deleting.userCount} người đang mang vai trò này sẽ giữ nguyên quyền hiện có (chép sang quyền cấp riêng). ` : ''}Vai trò bị gỡ khỏi danh sách.`}
        confirmLabel="Xoá"
        destructive
        onConfirm={() => deleting && remove(deleting)}
      />
    </div>
  )
}
