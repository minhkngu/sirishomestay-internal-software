'use client'

import { setListParams, useListParam } from '@/components/list/use-list-params'
import { RowMoreMenu } from '@/components/row-actions'

/**
 * Menu ⋯ của danh sách Khách hàng: việc phụ nằm đây thay vì thêm tab hay nút riêng.
 * "Xem khách đã lưu trữ" đổi ngay trong cùng bảng và giữ nguyên ô tìm kiếm, bộ lọc.
 */
export function TenantListMenu({ reviewCount, canReview }: { reviewCount: number; canReview: boolean }) {
  const showArchived = useListParam('archived') === '1'
  return (
    <RowMoreMenu
      label="Thao tác khác của danh sách"
      items={[
        ...(canReview
          ? [
              {
                key: 'review',
                label: `Cần đối chiếu${reviewCount > 0 ? ` (${reviewCount})` : ''}`,
                // Tải cả trang: chuyển trong app thì popup hồ sơ `tenants/[id]` bắt nhầm "review" là mã khách.
                href: '/tenants/review',
              },
            ]
          : []),
        {
          key: 'archived',
          label: showArchived ? 'Quay lại danh sách đang dùng' : 'Xem khách đã lưu trữ',
          onSelect: () => setListParams({ archived: showArchived ? null : '1' }),
        },
      ]}
    />
  )
}
