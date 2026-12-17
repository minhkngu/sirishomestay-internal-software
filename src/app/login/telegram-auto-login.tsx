'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useTelegram } from '@/components/telegram/telegram-provider'
import { LoginForm } from './login-form'

type AuthResult =
  { phase: 'pending' } | { phase: 'ready'; telegramLabel?: string } | { phase: 'disabled'; error: string }

export function TelegramAutoLogin() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const loggedOut = searchParams.get('logged_out') === '1'
  const { initData } = useTelegram()
  const [result, setResult] = useState<AuthResult>({ phase: 'pending' })

  useEffect(() => {
    if (!initData || loggedOut) return

    let cancelled = false
    fetch('/api/auth/telegram', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ initData }),
    })
      .then(async (res) => {
        const data = (await res.json()) as {
          status?: string
          redirectTo?: string
          error?: string
          telegramUser?: { username?: string | null; firstName?: string }
        }
        if (cancelled) return
        if (data.status === 'authenticated') {
          router.replace(data.redirectTo || '/')
          return
        }
        if (data.status === 'disabled') {
          setResult({ phase: 'disabled', error: data.error || 'Tài khoản đã bị khoá' })
          return
        }
        const label = data.telegramUser?.username
          ? `@${data.telegramUser.username}`
          : data.telegramUser?.firstName || undefined
        setResult({ phase: 'ready', telegramLabel: label })
      })
      .catch(() => {
        if (!cancelled) setResult({ phase: 'ready' })
      })

    return () => {
      cancelled = true
    }
  }, [initData, loggedOut, router])

  if (!initData || loggedOut) {
    return <LoginForm telegramInitData={initData || undefined} />
  }

  if (result.phase === 'pending') {
    return (
      <div className="rounded-2xl border border-border/80 bg-card p-6 text-center text-sm text-muted-foreground shadow-sm">
        Đang xác thực phiên Telegram…
      </div>
    )
  }

  if (result.phase === 'disabled') {
    return (
      <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-5 text-center text-sm font-medium text-destructive">
        {result.error}. Vui lòng liên hệ quản trị viên.
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {result.telegramLabel && (
        <div className="rounded-xl border border-primary/25 bg-primary/8 px-3.5 py-2.5 text-xs text-foreground">
          Đăng nhập một lần để liên kết tài khoản Telegram <strong>{result.telegramLabel}</strong> cho các lần mở sau.
        </div>
      )}
      <LoginForm telegramInitData={initData} />
    </div>
  )
}
