'use client'

import imageCompression from 'browser-image-compression'
import { fitWithin } from './image-size'

const MAIN = { maxSide: 1600, quality: 0.75 }
const THUMB = { maxSide: 300, quality: 0.7 }

async function toBlob(file: File, maxSide: number, quality: number): Promise<Blob> {
  const run = (fileType: 'image/webp' | 'image/jpeg') =>
    imageCompression(file, { maxWidthOrHeight: maxSide, initialQuality: quality, useWebWorker: true, fileType })
  let out: Blob | null = null
  try {
    out = await run('image/webp')
  } catch {
    // Trình duyệt không xuất được WebP: dùng JPEG bên dưới
  }
  // Safari và WebView trên iPhone không xuất được WebP từ canvas mà lặng lẽ trả PNG. PNG nặng hơn ảnh gốc nên thư viện
  // trả lại nguyên ảnh gốc chưa nén (ảnh nặng bị máy chủ từ chối vì quá dung lượng): gặp vậy thì nén lại bằng JPEG.
  if (!out || out.type !== 'image/webp') out = await run('image/jpeg')
  return out
}

type Decoded = { source: CanvasImageSource; width: number; height: number; release: () => void }

/** Lý do ngắn của một lỗi, kể cả khi trình duyệt trả về `Event` thay vì `Error`. */
function reason(e: unknown): string {
  if (e instanceof Error) return e.name === 'Error' ? e.message : e.name
  if (e && typeof e === 'object' && 'type' in e) return String((e as { type: unknown }).type)
  return 'lỗi không rõ'
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = (e) => reject(e)
    img.src = src
  })
}

const asBitmap = (b: ImageBitmap): Decoded => ({
  source: b,
  width: b.width,
  height: b.height,
  release: () => b.close(),
})

/**
 * Các cách đọc ảnh, thử lần lượt. Ảnh chụp nguyên độ phân giải máy ảnh rất lớn: trong trình duyệt nhúng
 * (Telegram, Zalo) việc giải mã cả ảnh dễ hết bộ nhớ, nên có cách giải mã thẳng ở kích thước nhỏ.
 */
const DECODERS: Array<[string, (file: File) => Promise<Decoded>]> = [
  ['bitmap', async (file) => asBitmap(await createImageBitmap(file))],
  [
    // Giải mã ở độ phân giải thấp ngay từ đầu, không dựng cả ảnh gốc trong bộ nhớ.
    'bitmap-nhỏ',
    async (file) => asBitmap(await createImageBitmap(file, { resizeWidth: MAIN.maxSide, resizeQuality: 'medium' })),
  ],
  [
    'img',
    async (file) => {
      const url = URL.createObjectURL(file)
      try {
        const img = await loadImage(url)
        return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => {} }
      } finally {
        URL.revokeObjectURL(url)
      }
    },
  ],
  [
    'dataurl',
    async (file) => {
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error ?? new Error('FileReader'))
        reader.readAsDataURL(file)
      })
      const img = await loadImage(url)
      return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => {} }
    },
  ],
]

async function decode(file: File): Promise<Decoded> {
  const failures: string[] = []
  for (const [name, run] of DECODERS) {
    try {
      const decoded = await run(file)
      if (decoded.width > 0 && decoded.height > 0) return decoded
      failures.push(`${name}: ảnh rỗng`)
    } catch (e) {
      failures.push(`${name}: ${reason(e)}`)
    }
  }
  const mb = (file.size / 1024 / 1024).toFixed(1)
  throw new Error(
    `Không đọc được ảnh (${file.type || 'không rõ loại'}, ${mb} MB). Hãy chọn ảnh khác hoặc chụp lại. [${failures.join('; ')}]`,
  )
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

/** Vẽ ảnh đã giải mã về cạnh dài `maxSide` rồi xuất WebP; nếu trình duyệt không xuất được WebP thì dùng JPEG. */
async function drawBlob(decoded: Decoded, maxSide: number, quality: number): Promise<Blob> {
  const { width, height } = fitWithin(decoded.width, decoded.height, maxSide)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Trình duyệt không vẽ được ảnh')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(decoded.source, 0, 0, width, height)
  const webp = await canvasBlob(canvas, 'image/webp', quality)
  if (webp && webp.type === 'image/webp') return webp
  const jpeg = await canvasBlob(canvas, 'image/jpeg', quality)
  if (jpeg) return jpeg
  throw new Error('Trình duyệt không xuất được ảnh')
}

/** Cách dự phòng khi thư viện nén không đọc được ảnh: tự giải mã (nhiều cách) và vẽ lại, vẫn nén như bình thường. */
async function compressFallback(file: File): Promise<{ main: Blob; thumb: Blob }> {
  const decoded = await decode(file)
  try {
    const main = await drawBlob(decoded, MAIN.maxSide, MAIN.quality)
    const thumb = await drawBlob(decoded, THUMB.maxSide, THUMB.quality)
    return { main, thumb }
  } finally {
    decoded.release()
  }
}

/**
 * Nén ảnh trên trình duyệt: cạnh dài 1600px / chất lượng ~0.75, kèm thumbnail 300px.
 * `maxBytes`: nếu ảnh nén xong vẫn nặng hơn mức này thì nén lại bằng cách tự vẽ (không trả ảnh gốc quá nặng).
 */
export async function compressImage(file: File, maxBytes = Infinity): Promise<{ main: Blob; thumb: Blob }> {
  try {
    const [main, thumb] = await Promise.all([
      toBlob(file, MAIN.maxSide, MAIN.quality),
      toBlob(file, THUMB.maxSide, THUMB.quality),
    ])
    if (main.size > maxBytes || thumb.size > maxBytes) return compressFallback(file)
    return { main, thumb }
  } catch {
    // Ảnh quá lớn hoặc trình duyệt nhúng không giải mã nổi: thử các cách đọc khác, vẫn nén như thường.
    return compressFallback(file)
  }
}
