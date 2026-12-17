import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openAppFile } from '@/lib/open-file'

describe('openAppFile', () => {
  const assignMock = vi.fn()
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('window', {
      location: { origin: 'https://siris.example.com', assign: assignMock },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('ngoài Telegram: điều hướng trực tiếp tới /api/files/<id>', async () => {
    await openAppFile('file-1')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(assignMock).toHaveBeenCalledWith('https://siris.example.com/api/files/file-1')
  })

  it('trong Telegram có downloadFile: fetch ?format=json và gọi Telegram.WebApp.downloadFile', async () => {
    const downloadFile = vi.fn()
    const openLink = vi.fn()
    vi.stubGlobal('window', {
      location: { origin: 'https://siris.example.com', assign: assignMock },
      Telegram: { WebApp: { initData: 'abc', downloadFile, openLink } },
    })
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ url: 'https://cdn.example.com/signed.docx', fileName: 'hop-dong.docx' }),
    })

    await openAppFile('file-2')
    expect(fetchMock).toHaveBeenCalledWith('/api/files/file-2?format=json')
    expect(downloadFile).toHaveBeenCalledWith({
      url: 'https://cdn.example.com/signed.docx',
      file_name: 'hop-dong.docx',
    })
    expect(openLink).not.toHaveBeenCalled()
  })

  it('trong Telegram không có downloadFile (hoặc inline): gọi Telegram.WebApp.openLink', async () => {
    const openLink = vi.fn()
    vi.stubGlobal('window', {
      location: { origin: 'https://siris.example.com', assign: assignMock },
      Telegram: { WebApp: { initData: 'abc', openLink } },
    })
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ url: 'https://cdn.example.com/signed.pdf', fileName: 'hoa-don.pdf' }),
    })

    await openAppFile('file-3', { inline: true })
    expect(fetchMock).toHaveBeenCalledWith('/api/files/file-3?format=json&inline=1')
    expect(openLink).toHaveBeenCalledWith('https://cdn.example.com/signed.pdf')
  })
})
