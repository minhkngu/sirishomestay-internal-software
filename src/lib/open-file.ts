type TgWebAppFileApi = {
  initData?: string
  downloadFile?: (params: { url: string; file_name: string }) => void
  openLink?: (url: string) => void
}

/**
 * Mở hoặc tải tệp từ `/api/files/<id>` tương thích cả trình duyệt thường và Telegram Mini App WebView.
 */
export async function openAppFile(fileId: string, options?: { inline?: boolean }): Promise<void> {
  const inlineQuery = options?.inline ? '&inline=1' : ''
  const webApp = (window as Window & { Telegram?: { WebApp?: TgWebAppFileApi } }).Telegram?.WebApp

  if (!webApp?.initData) {
    const fallbackUrl = new URL(`/api/files/${fileId}${options?.inline ? '?inline=1' : ''}`, window.location.origin)
    window.location.assign(fallbackUrl.toString())
    return
  }

  const res = await fetch(`/api/files/${fileId}?format=json${inlineQuery}`)
  if (!res.ok) {
    throw new Error('Không thể tải tệp')
  }
  const info = (await res.json()) as { url: string; fileName?: string }

  if (!options?.inline && typeof webApp.downloadFile === 'function') {
    webApp.downloadFile({ url: info.url, file_name: info.fileName || fileId })
    return
  }
  if (typeof webApp.openLink === 'function') {
    webApp.openLink(info.url)
    return
  }
  window.location.assign(info.url)
}
