'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { generatePassword } from '../domain/password'
import { setUserPassword } from '../server/users/actions'

/** Admin tự đặt mật khẩu mới cho người dùng. Mật khẩu không được lưu hay ghi nhật ký. */
export function PasswordDialog({
  userId,
  userName,
  open,
  onOpenChange,
}: {
  userId: string
  userName: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [shown, setShown] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pending, start] = useTransition()

  const submit = () =>
    start(async () => {
      const r = await setUserPassword(userId, { password, confirm })
      if (!r.ok) {
        setErrors({ ...(r.fieldErrors ?? {}), _: r.error })
        return
      }
      toast.success('Đã đặt mật khẩu')
      setPassword('')
      setConfirm('')
      onOpenChange(false)
    })

  return (
    <FormDialog title="Đặt mật khẩu" description={userName} open={open} onOpenChange={onOpenChange} size="sm">
      <div className="space-y-3.5">
        <div className="space-y-1.5">
          <Label htmlFor="pw">Mật khẩu mới</Label>
          <Input
            id="pw"
            type={shown ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {errors.password && <p className="text-sm text-destructive">{errors.password}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pw2">Nhập lại mật khẩu</Label>
          <Input
            id="pw2"
            type={shown ? 'text' : 'password'}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
          {errors.confirm && <p className="text-sm text-destructive">{errors.confirm}</p>}
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              const p = generatePassword()
              setPassword(p)
              setConfirm(p)
              setShown(true)
            }}
          >
            Tạo ngẫu nhiên
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setShown(!shown)}>
            {shown ? 'Ẩn' : 'Hiện'}
          </Button>
        </div>
        {errors._ && !errors.password && !errors.confirm && <p className="text-sm text-destructive">{errors._}</p>}
        <div className="flex justify-end">
          <Button onClick={submit} disabled={pending}>
            Đặt mật khẩu
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
