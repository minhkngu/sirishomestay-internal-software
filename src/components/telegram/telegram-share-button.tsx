'use client'

import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { PaperPlaneTiltIcon as Send } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { useTelegram } from '@/components/telegram/telegram-provider'
import { Button } from '@/components/ui/button'

export function useTelegramEnabledEvents() {
  return useQuery({
    queryKey: ['telegram-enabled-events'],
    queryFn: async () => {
      const res = await fetch('/api/telegram/share')
      if (!res.ok) return [] as string[]
      const data = (await res.json()) as { enabledEventTypes?: string[] }
      return data.enabledEventTypes ?? []
    },
    staleTime: 60_000,
  })
}

export function TelegramShareButton({
  kind,
  id,
}: {
  kind: 'lease' | 'tenant' | 'incident'
  id: string
  fallbackQuery?: string
}) {
  const { hapticSelect } = useTelegram()
  const { data: enabledEvents = [] } = useTelegramEnabledEvents()
  const [busy, setBusy] = useState(false)

  if (!enabledEvents.includes(`manual_share_${kind}`)) return null

  const share = async () => {
    hapticSelect()
    setBusy(true)
    try {
      const res = await fetch('/api/telegram/share', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, id }),
      })
      const data = (await res.json()) as { sent?: number; error?: string }
      if (!res.ok) {
        toast.error(data.error || 'Không gửi được vào nhóm Telegram')
        return
      }
      toast.success(`Đã gửi vào ${data.sent ?? 1} nhóm Telegram`)
    } catch {
      toast.error('Không gửi được vào nhóm Telegram')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button type="button" size="xs" variant="outline" disabled={busy} onClick={share} className="gap-1">
      <Send className="size-3" />
      <span>{busy ? 'Đang gửi…' : 'Gửi nhóm'}</span>
    </Button>
  )
}
