import { Suspense } from 'react'
import { BuildingsIcon as Building2 } from '@phosphor-icons/react/ssr'
import { LoginForm } from './login-form'
import { TelegramAutoLogin } from './telegram-auto-login'

export default function LoginPage() {
  return (
    <main className="flex min-h-screen w-full flex-col items-center justify-center bg-background px-4 py-12">
      <div className="mx-auto flex w-full max-w-lg flex-col gap-6">
        <div className="text-center">
          <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Building2 className="size-5" />
          </div>
          <p className="text-[13px] font-medium text-primary">Siris Residences</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">Không gian làm việc Siris</h1>
          <p className="mt-1 text-sm text-muted-foreground">Đăng nhập để quản lý các toà nhà và công việc hằng ngày.</p>
        </div>

        <Suspense fallback={<LoginForm />}>
          <TelegramAutoLogin />
        </Suspense>
      </div>
    </main>
  )
}
