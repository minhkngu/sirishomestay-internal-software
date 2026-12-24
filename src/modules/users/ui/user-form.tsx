'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { roleSourceLabel, type Permission } from '@/domain/access'
import { generatePassword } from '../domain/password'
import { startSandbox } from '../server/sandbox/actions'
import { createUser, unlinkUserTelegram, updateUser } from '../server/users/actions'
import { EffectiveAccessCard } from './effective-access-card'
import { PasswordDialog } from './password-dialog'
import { PermissionGrid } from './permission-grid'

type RoleOption = { id: string; name: string; permissions: Permission[]; isSystem: boolean }

type Props = {
  facilities: { id: string; name: string }[]
  roles: RoleOption[]
  /** Có thì gọi sau khi lưu xong (dùng trong popup) thay cho chuyển về /users. */
  onSaved?: () => void
  /** Cho phép bật thử như tài khoản này (quản trị viên, không phải chính mình). */
  canSandbox?: boolean
  /** Tên hồ sơ nhân viên gắn với tài khoản, nếu có. */
  employeeName?: string | null
  user?: {
    id: string
    email: string
    fullName: string
    isActive: boolean
    isAdmin: boolean
    roleIds: string[]
    allFacilities: boolean
    telegramUserId?: string | null
    telegramUsername?: string | null
    facilityIds: string[]
    /** Chỉ quyền cấp riêng; quyền theo vai trò đến từ `roleIds`. */
    ownPermissions: Permission[]
  }
}

export function UserForm({ facilities, roles, user, onSaved, canSandbox, employeeName }: Props) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [email, setEmail] = useState(user?.email ?? '')
  const [fullName, setFullName] = useState(user?.fullName ?? '')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isActive, setIsActive] = useState(user?.isActive ?? true)
  const [roleIds, setRoleIds] = useState<string[]>(user?.roleIds ?? [])
  const [allFacilities, setAllFacilities] = useState(user?.allFacilities ?? false)
  const [facilityIds, setFacilityIds] = useState<string[]>(user?.facilityIds ?? [])
  const [permissions, setPermissions] = useState<Permission[]>(user?.ownPermissions ?? [])
  const [settingPassword, setSettingPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const chosenRoles = roles.filter((r) => roleIds.includes(r.id))
  const isAdmin = chosenRoles.some((r) => r.isSystem)
  /** Quyền đang đến từ vai trò đã chọn, kèm tên vai trò: sửa vai trò thì quyền này đổi theo. */
  const fromRoles: Record<string, string[]> = {}
  for (const r of chosenRoles) for (const p of r.permissions) (fromRoles[p] ??= []).push(roleSourceLabel(r.name))
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const effective = [...new Set([...permissions, ...(Object.keys(fromRoles) as Permission[])])]

  /** Xem thử như người này với đúng quyền và cơ sở đang chọn trên form (chưa cần lưu). */
  function preview() {
    if (!user) return
    setError(null)
    start(async () => {
      const r = await startSandbox({
        targetUserId: user.id,
        permissions: effective,
        facilityIds: allFacilities ? facilities.map((f) => f.id) : facilityIds,
        allFacilities,
      })
      if (!r.ok) return setError(r.error)
      onSaved?.()
      router.refresh()
    })
  }

  function submit() {
    setError(null)
    setFieldErrors({})
    start(async () => {
      const access = {
        fullName,
        facilityIds: isAdmin || allFacilities ? [] : facilityIds,
        allFacilities: !isAdmin && allFacilities,
        permissions: isAdmin ? [] : permissions,
        isAdmin,
        roleIds,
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
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">Vai trò</legend>
        {roles.length === 0 ? (
          <p className="text-sm text-muted-foreground">Chưa có vai trò nào.</p>
        ) : (
          <div className="flex flex-wrap gap-x-5 gap-y-1.5">
            {roles.map((r) => (
              <label key={r.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={roleIds.includes(r.id)}
                  onChange={() => setRoleIds(toggle(roleIds, r.id))}
                />
                {r.name}
              </label>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Quyền của vai trò cập nhật theo vai trò: sửa vai trò thì mọi người đang mang vai trò đổi theo. Quyền cấp riêng
          bên dưới chỉ thêm cho người này.
        </p>
        {fieldErrors.roleIds && <p className="text-sm text-destructive">{fieldErrors.roleIds}</p>}
      </fieldset>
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
      <EffectiveAccessCard
        isAdmin={isAdmin}
        allFacilities={allFacilities}
        facilityNames={facilities.filter((f) => facilityIds.includes(f.id)).map((f) => f.name)}
        permissions={effective}
        telegramLinked={!!user?.telegramUserId}
        employeeName={employeeName ?? null}
      />
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">Phạm vi cơ sở</legend>
        {isAdmin ? (
          <p className="text-sm text-muted-foreground">Quản trị viên: tất cả cơ sở</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-x-5 gap-y-1.5">
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" name="scope" checked={allFacilities} onChange={() => setAllFacilities(true)} />
                Tất cả cơ sở
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" name="scope" checked={!allFacilities} onChange={() => setAllFacilities(false)} />
                Chọn từng cơ sở
              </label>
            </div>
            {!allFacilities && (
              <div className="flex flex-wrap gap-x-5 gap-y-1.5">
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
            <p className="text-xs text-muted-foreground">
              {allFacilities
                ? 'Gồm cả cơ sở mở sau này và cơ sở đã ngừng, thấy khoản Chung (không thuộc cơ sở nào).'
                : 'Cơ sở mở sau này không tự thêm; khoản Chung chỉ thấy khi được chọn đủ mọi cơ sở đang có.'}{' '}
              Hồ sơ khách không còn thuộc cơ sở nào chỉ quản trị viên thấy.
            </p>
          </>
        )}
      </fieldset>
      <div className="space-y-2">
        <PermissionGrid value={permissions} inherited={fromRoles} disabled={isAdmin} onChange={setPermissions} />
        {fieldErrors.permissions && <p className="text-sm text-destructive">{fieldErrors.permissions}</p>}
      </div>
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
      <div className="flex flex-wrap gap-2">
        <Button onClick={submit} disabled={pending}>
          {user ? 'Lưu' : 'Tạo người dùng'}
        </Button>
        {user && (
          <Button variant="outline" onClick={() => setSettingPassword(true)} disabled={pending}>
            Đặt lại mật khẩu
          </Button>
        )}
        {user && canSandbox && user.isActive && !isAdmin && (
          <Button variant="outline" onClick={preview} disabled={pending}>
            Bật thử như người này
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
    </div>
  )
}
