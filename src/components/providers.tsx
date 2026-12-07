'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Suspense, useState, type ReactNode } from 'react'
import { ScrollRestorer } from '@/components/scroll-restorer'
import { TelegramProvider } from '@/components/telegram/telegram-provider'
import { Toaster } from '@/components/ui/sonner'

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 0, refetchOnWindowFocus: false, retry: false } } }),
  )
  return (
    <QueryClientProvider client={client}>
      <Suspense fallback={null}>
        <ScrollRestorer />
      </Suspense>
      <TelegramProvider>{children}</TelegramProvider>
      <Toaster richColors position="top-center" />
    </QueryClientProvider>
  )
}
