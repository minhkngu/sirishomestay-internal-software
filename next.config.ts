import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ['@napi-rs/canvas'],
  outputFileTracingIncludes: {
    '/*': [
      './src/modules/documents/server/pdf/fonts/*.ttf',
      './node_modules/pdfkit/js/standard-fonts/**/*.cjs',
      './node_modules/@napi-rs/canvas*/**/*',
    ],
  },
  experimental: {
    // Nhập Excel gửi file/dòng dữ liệu qua server action (mặc định chỉ 1MB)
    serverActions: { bodySizeLimit: '12mb' },
    // Giữ trang đã xem trong trình duyệt tới khi F5, tự lưu (revalidatePath) hoặc bấm "Làm mới",
    // để chuyển tab không gọi lại server.
    staleTimes: { dynamic: 3600, static: 3600 },
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org;",
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
        ],
      },
    ]
  },
  webpack(config) {
    config.module.rules.push({ test: /globals\.css$/, use: [{ loader: '@tailwindcss/turbopack' }] })
    return config
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
}

export default nextConfig
