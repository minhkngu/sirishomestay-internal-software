'use client'

import { useActionState, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { LockIcon as Lock, EnvelopeIcon as Mail } from '@phosphor-icons/react/ssr'
import { login } from './actions'

export function LoginForm({ telegramInitData }: { telegramInitData?: string }) {
  const [state, action, pending] = useActionState(login, null)
  // React xoá trắng form sau mỗi lần gửi: giữ email và lựa chọn ghi nhớ trong state, chỉ mật khẩu nhập lại.
  const [email, setEmail] = useState('')
  const [remember, setRemember] = useState(true)
  return (
    <Card className="border-border/80">
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-semibold tracking-tight">Siris — Đăng nhập</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-4">
          <input type="hidden" name="telegramInitData" value={telegramInitData ?? ''} />
          <input type="hidden" name="remember" value={remember ? '1' : '0'} />
          <div className="space-y-1.5">
            <Label htmlFor="email" className="text-xs font-medium text-foreground/80">
              Email
            </Label>
            <div className="relative">
              <Input
                id="email"
                name="email"
                type="email"
                placeholder="ten@siris.vn"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pl-9"
              />
              <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/70" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password" className="text-xs font-medium text-foreground/80">
              Mật khẩu
            </Label>
            <div className="relative">
              <Input
                id="password"
                name="password"
                type="password"
                placeholder="••••••••"
                autoComplete="current-password"
                required
                className="pl-9"
              />
              <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/70" />
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground/80">
            <Checkbox
              aria-label="Ghi nhớ đăng nhập"
              checked={remember}
              onCheckedChange={(checked) => setRemember(checked === true)}
            />
            Ghi nhớ đăng nhập
          </label>
          {state && !state.ok && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/20 bg-destructive/10 p-2.5 text-xs font-medium text-destructive"
            >
              {state.error}
            </div>
          )}
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
