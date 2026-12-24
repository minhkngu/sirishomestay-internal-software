'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { Permission } from '@/domain/access'
import { createRoleAction, updateRoleAction } from '../server/roles/actions'
import { PermissionGrid } from './permission-grid'

export function RoleDialog({
  role,
  open,
  onOpenChange,
}: {
  role?: { id: string; name: string; permissions: Permission[]; isSystem: boolean; userCount?: number }
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [name, setName] = useState(role?.name ?? '')
  const [permissions, setPermissions] = useState<Permission[]>(role?.permissions ?? [])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pending, start] = useTransition()
  const readOnly = role?.isSystem ?? false

  const submit = () =>
    start(async () => {
      const input = { name, permissions }
      const r = role ? await updateRoleAction(role.id, input) : await createRoleAction(input)
      if (!r.ok) {
        setErrors({ ...(r.fieldErrors ?? {}), _: r.error })
        return
      }
      toast.success(role ? 'Đã sửa vai trò' : 'Đã thêm vai trò')
      onOpenChange(false)
      router.refresh()
    })

  return (
    <FormDialog
      title={role ? (readOnly ? 'Vai trò hệ thống' : 'Sửa vai trò') : 'Thêm vai trò'}
      description={readOnly ? 'Vai trò hệ thống chỉ xem, không sửa được.' : undefined}
      size="xl"
      open={open}
      onOpenChange={onOpenChange}
    >
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="role-name">Tên vai trò</Label>
          <Input id="role-name" value={name} disabled={readOnly} onChange={(e) => setName(e.target.value)} />
          {errors.name && <p className="text-sm text-destructive">{errors.name}</p>}
        </div>
        {role && !readOnly && !!role.userCount && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
            Đang áp dụng cho {role.userCount} người. Lưu sẽ đổi quyền của cả {role.userCount} người ngay lập tức.
          </p>
        )}
        <PermissionGrid value={permissions} onChange={setPermissions} disabled={readOnly} />
        {errors._ && !errors.name && <p className="text-sm text-destructive">{errors._}</p>}
        {!readOnly && (
          <div className="flex justify-end">
            <Button onClick={submit} disabled={pending}>
              Lưu
            </Button>
          </div>
        )}
      </div>
    </FormDialog>
  )
}
