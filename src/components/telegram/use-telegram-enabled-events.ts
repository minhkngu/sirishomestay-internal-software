'use client'

import { useQuery } from '@tanstack/react-query'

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
