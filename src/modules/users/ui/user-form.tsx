'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { Permission } from '@/domain/access'
import { generatePassword } from '../domain/password'
import { createUser, unlinkUserTelegram, updateUser } from '../server/users/actions'
import { PasswordDialog } from './password-dialog'
import { PermissionGrid } from './permission-grid'

type RoleOption = { id: string; name: string; permissions: Permission[]; isSystem: boolean }

type Props = {
  facilities: { id: string; name: string }[]
  roles: RoleOption[]
  /** Có thì gọi sau khi lưu xong (dùng trong popup) thay cho chuyển về /users. */
  onSaved?: () => void
  user?: {
    id: string
    email: string
    fullName: string
    isActive: boolean
    isAdmin: boolean
    roleId: string | null
    telegramUserId?: string | null
    telegramUsername?: string | null
    facilityIds: string[]
    permissions: Permission[]
  }
}

const NO_ROLE = ''

export function UserForm({ facilities, roles, user, onSaved }: Props) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [email, setEmail] = useState(user?.email ?? '')
  const [fullName, setFullName] = useState(user?.fullName ?? '')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isActive, setIsActive] = useState(user?.isActive ?? true)
  const [roleId, setRoleId] = useState(user?.roleId ?? NO_ROLE)
  const [facilityIds, setFacilityIds] = useState<string[]>(user?.facilityIds ?? [])
  const [permissions, setPermissions] = useState<Permission[]>(user?.permissions ?? [])
  const [touched, setTouched] = useState(false)
  const [pendingRole, setPendingRole] = useState<string | null>(null)
  const [settingPassword, setSettingPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const role = roles.find((r) => r.id === roleId)
  const isAdmin = role?.isSystem ?? false
  /** Ô Tất cả chỉ tích nhanh mọi cơ sở đang có; cơ sở mở sau phải phân thêm. */
  const allFacilities = facilities.length > 0 && facilities.every((f) => facilityIds.includes(f.id))
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

  function applyRole(id: string) {
    const next = roles.find((r) => r.id === id)
    setRoleId(id)
    if (next) setPermissions(next.isSystem ? [] : next.permissions)
    setTouched(false)
  }
  function chooseRole(id: string) {
    if (id === roleId) return
    // Đã chỉnh tay quyền thì hỏi trước khi thay bằng quyền của vai trò
    if (touched && id !== NO_ROLE) setPendingRole(id)
    else applyRole(id)
  }

  function submit() {
    setError(null)
    setFieldErrors({})
    start(async () => {
      const access = {
        fullName,
        facilityIds: isAdmin ? [] : facilityIds,
        permissions: isAdmin ? [] : permissions,
        isAdmin,
        roleId: roleId || null,
      }
      const r = user
        ? await updateUser(user.id, { ...access, isActive })
        : await createUser({ ...access, email, password })
      if (!r.ok) {
        setError(r.error)
        setFieldErrors(r.fieldErrors ?? {})
        return
      }
      if (onSaved) onSaved()
      else router.push('/users')
      router.refresh()
    })
  }

  function unlinkTelegram() {
    if (!user) return
    setError(null)
    start(async () => {
      const r = await unlinkUserTelegram(user.id)
      if (!r.ok) setError(r.error)
      else router.refresh()
    })
  }
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={!!user} />
          {fieldErrors.email && <p className="text-sm text-destructive">{fieldErrors.email}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fullName">Họ tên</Label>
          <Input id="fullName" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          {fieldErrors.fullName && <p className="text-sm text-destructive">{fieldErrors.fullName}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="role">Vai trò</Label>
          <OptionSelect
            id="role"
            value={roleId}
            onValueChange={chooseRole}
            options={[
              { value: NO_ROLE, label: 'Không vai trò' },
              ...roles.map((r) => ({ value: r.id, label: r.name })),
            ]}
          />
          {fieldErrors.roleId && <p className="text-sm text-destructive">{fieldErrors.roleId}</p>}
        </div>
      </div>
      {!user && (
        <div className="space-y-1.5 sm:max-w-md">
          <Label htmlFor="password">Mật khẩu</Label>
          <div className="flex gap-2">
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setPassword(generatePassword())
                setShowPassword(true)
              }}
            >
              Tạo ngẫu nhiên
            </Button>
          </div>
          {fieldErrors.password && <p className="text-sm text-destructive">{fieldErrors.password}</p>}
        </div>
      )}
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">Cơ sở được truy cập</legend>
        {isAdmin ? (
          <p className="text-sm text-muted-foreground">Tất cả cơ sở</p>
        ) : (
          <div className="flex flex-wrap gap-x-5 gap-y-1.5">
            {facilities.length > 0 && (
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={allFacilities}
                  onChange={() => setFacilityIds(allFacilities ? [] : facilities.map((f) => f.id))}
                />
                Tất cả
              </label>
            )}
            {facilities.map((f) => (
              <label key={f.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={facilityIds.includes(f.id)}
                  onChange={() => setFacilityIds(toggle(facilityIds, f.id))}
                />
                {f.name}
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Quyền</legend>
        <PermissionGrid
          value={permissions}
          disabled={isAdmin}
          onChange={(next) => {
            setPermissions(next)
            setTouched(true)
          }}
        />
        {fieldErrors.permissions && <p className="text-sm text-destructive">{fieldErrors.permissions}</p>}
      </fieldset>
      {user && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={isActive} onChange={() => setIsActive(!isActive)} /> Tài khoản đang hoạt động
        </label>
      )}
      {user && (
        <div className="rounded-md border bg-muted/30 p-3 text-sm space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Telegram:{' '}
              <strong>
                {user.telegramUserId
                  ? user.telegramUsername
                    ? `@${user.telegramUsername} (ID: ${user.telegramUserId})`
                    : `ID: ${user.telegramUserId}`
                  : 'Chưa liên kết'}
              </strong>
            </span>
            {user.telegramUserId && (
              <Button type="button" size="sm" variant="outline" onClick={unlinkTelegram} disabled={pending}>
                Gỡ liên kết Telegram
              </Button>
            )}
          </div>
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button onClick={submit} disabled={pending}>
          {user ? 'Lưu' : 'Tạo người dùng'}
        </Button>
        {user && (
          <Button variant="outline" onClick={() => setSettingPassword(true)} disabled={pending}>
            Đặt lại mật khẩu
          </Button>
        )}
      </div>
      {user && (
        <PasswordDialog
          userId={user.id}
          userName={user.fullName}
          open={settingPassword}
          onOpenChange={setSettingPassword}
        />
      )}
      <ConfirmDialog
        open={pendingRole !== null}
        onOpenChange={(o) => !o && setPendingRole(null)}
        title={`Thay quyền đang chọn bằng quyền của vai trò ${roles.find((r) => r.id === pendingRole)?.name ?? ''}?`}
        description="Các quyền bạn đã chỉnh tay sẽ mất."
        confirmLabel="Thay quyền"
        onConfirm={() => {
          if (pendingRole) applyRole(pendingRole)
          setPendingRole(null)
        }}
      />
    </div>
  )
}
