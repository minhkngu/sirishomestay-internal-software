'use client'

import { RowActions, RowMoreMenu, RowPrimaryButton, type RowMenuItem } from '@/components/row-actions'
import type { PaymentRequestItem } from '../server/requests/service'

/**
 * Đề nghị chi chỉ lo việc chi: mỗi dòng nhiều nhất một nút Đã chi, mọi việc còn lại (Sửa, Từ chối, Xoá) nằm trong ⋯
 * để các dòng thẳng hàng như nhau.
 */
export function RequestRowActions({
  request,
  onPay,
  onReturn,
  onEdit,
  onDelete,
}: {
  request: PaymentRequestItem
  onPay: () => void
  onReturn: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const { allowed, code, status } = request
  const items: RowMenuItem[] = []
  if (allowed.edit) items.push({ key: 'edit', label: 'Sửa', onSelect: onEdit })
  // Từ chối ở đây chỉ dành cho phiếu đã duyệt, chưa chi (quản trị viên).
  if (allowed.reject && status === 'approved') items.push({ key: 'reject', label: 'Từ chối', onSelect: onReturn })
  if (allowed.remove) items.push({ key: 'delete', label: 'Xoá', onSelect: onDelete })
  return (
    <RowActions>
      {allowed.pay && <RowPrimaryButton onClick={onPay}>Đã chi</RowPrimaryButton>}
      {items.length > 0 && <RowMoreMenu label={`Thao tác khác ${code}`} items={items} />}
    </RowActions>
  )
}
