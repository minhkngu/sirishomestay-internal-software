import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { listFiles, type FileRow } from './files/service'
import type { OwnerType } from './files/owners'
import { getStorage } from './storage'
import type { TelegramPhoto } from './telegram-notifications'

/** Một album Telegram nhận tối đa chừng này ảnh. */
export const TELEGRAM_MAX_PHOTOS = 10

/**
 * Ảnh đính kèm của một bản ghi để gửi kèm tin bot: chỉ lấy ảnh (bỏ PDF), tối đa một album.
 * `extra` là số ảnh còn lại không gửi được, để tin ghi "xem thêm trong hệ thống".
 * Người xem không có quyền với bản ghi thì không có ảnh; ảnh đọc lỗi thì bỏ qua, không làm hỏng tin.
 * `only` giữ lại một nhóm ảnh (ví dụ chỉ biên nhận đã chi).
 */
export async function readTelegramPhotos(
  db: DB,
  ctx: AccessContext,
  ownerType: OwnerType,
  ownerId: string,
  only?: (file: FileRow) => boolean,
): Promise<{ photos: TelegramPhoto[]; extra: number }> {
  let rows: Awaited<ReturnType<typeof listFiles>>
  try {
    rows = (await listFiles(db, ctx, ownerType, ownerId)).filter(
      (f) => f.contentType.startsWith('image/') && (!only || only(f)),
    )
  } catch {
    return { photos: [], extra: 0 }
  }
  const storage = getStorage()
  const photos: TelegramPhoto[] = []
  for (const file of rows.slice(0, TELEGRAM_MAX_PHOTOS)) {
    try {
      photos.push({
        data: await storage.read(file.storageKey),
        contentType: file.contentType,
        name: file.name || 'anh.jpg',
      })
    } catch (error) {
      console.error('Không đọc được ảnh để gửi Telegram:', error)
    }
  }
  return { photos, extra: Math.max(0, rows.length - photos.length) }
}

/** Chú thích dưới ảnh; có ảnh chưa gửi hết thì nhắc xem tiếp trong hệ thống. */
export const telegramPhotoCaption = (caption: string, extra: number) =>
  extra > 0 ? `${caption}\n(còn ${extra} ảnh nữa, xem trong hệ thống)` : caption
