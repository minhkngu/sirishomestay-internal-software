import { redirect } from 'next/navigation'

/** Đường cũ của Danh mục: nay là tab Mẫu trong trang Tài sản (ghim, link Telegram, F5 cũ vẫn dùng được). */
export default function CatalogPage() {
  redirect('/assets?tab=models')
}
