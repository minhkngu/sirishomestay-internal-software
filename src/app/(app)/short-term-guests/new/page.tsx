import { redirect } from 'next/navigation'

/** Không còn màn đăng ký riêng: thêm khách ngắn hạn là thêm khách ở Khách hàng. */
export default function NewShortTermGuestRedirect() {
  redirect('/tenants/new')
}
