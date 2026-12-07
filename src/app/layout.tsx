import type { Metadata } from 'next'
import localFont from 'next/font/local'
import { Providers } from '@/components/providers'
import './globals.css'

const beVietnam = localFont({
  src: [
    {
      path: './fonts/BeVietnamPro-Regular.ttf',
      weight: '400',
      style: 'normal',
    },
    {
      path: './fonts/BeVietnamPro-Medium.ttf',
      weight: '500',
      style: 'normal',
    },
    {
      path: './fonts/BeVietnamPro-SemiBold.ttf',
      weight: '600',
      style: 'normal',
    },
    {
      path: './fonts/BeVietnamPro-Bold.ttf',
      weight: '700',
      style: 'normal',
    },
  ],
  variable: '--font-sans',
  display: 'swap',
  adjustFontFallback: false,
  preload: true,
})

export const metadata: Metadata = {
  title: 'Siris Residences',
  description: 'Quản lý khách thuê dài hạn',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // Telegram SDK ghi biến --tg-* vào <html> trước khi React hydrate
    <html
      lang="vi"
      className={`${beVietnam.variable} ${beVietnam.className} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* eslint-disable-next-line @next/next/no-sync-scripts -- Telegram WebApp SDK cần chạy trước khi React hydrate để đọc initData ngay */}
        <script src="https://telegram.org/js/telegram-web-app.js" />
      </head>
      <body className={`${beVietnam.className} min-h-full flex flex-col font-sans pb-[var(--tg-safe-bottom,0px)]`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
