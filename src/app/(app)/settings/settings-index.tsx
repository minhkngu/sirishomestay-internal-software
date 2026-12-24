'use client'

import Link from 'next/link'

type Entry = { name: string; where: string; effect: string; tab: string; sub?: string }

const GROUPS: { title: string; entries: Entry[] }[] = [
  {
    title: 'Hợp đồng và hoá đơn',
    entries: [
      {
        name: 'Tính tiền lẻ ngày',
        where: 'Hoá đơn. Toàn công ty, hợp đồng có thể đặt riêng.',
        effect: 'Khi lập hoặc tính lại hoá đơn sau khi lưu.',
        tab: 'general',
      },
      {
        name: 'Hạn thanh toán hoá đơn',
        where: 'Hoá đơn. Toàn công ty, hợp đồng có thể đặt riêng.',
        effect: 'Hoá đơn lập hoặc duyệt sau khi lưu; hạn đã có giữ nguyên.',
        tab: 'general',
      },
      {
        name: 'Tài khoản nhận tiền',
        where: 'Mã QR trên hoá đơn. Cơ sở có tài khoản riêng thì dùng tài khoản của cơ sở.',
        effect: 'Ngay khi mở hoặc xuất hoá đơn sau khi lưu.',
        tab: 'bank',
      },
      {
        name: 'Phí dịch vụ và đơn giá',
        where: 'Hợp đồng, phụ lục, hoá đơn. Giá mặc định toàn công ty, giá riêng theo cơ sở.',
        effect: 'Khi chọn phí sau khi lưu; hợp đồng đã ghi giá giữ nguyên.',
        tab: 'fees',
      },
    ],
  },
  {
    title: 'Cơ sở và vận hành',
    entries: [
      {
        name: 'Loại đồng hồ',
        where: 'Chỉ số điện nước. Toàn công ty.',
        effect: 'Ngay sau khi lưu.',
        tab: 'meter-types',
      },
      { name: 'Tiện ích phòng', where: 'Hồ sơ phòng. Toàn công ty.', effect: 'Ngay sau khi lưu.', tab: 'amenities' },
      {
        name: 'Loại tài sản',
        where: 'Tài sản, mẫu sản phẩm, mua hàng. Toàn công ty.',
        effect: 'Ngay sau khi lưu.',
        tab: 'asset-categories',
      },
      {
        name: 'Nhóm thu chi',
        where: 'Quỹ tiền mặt tại toà. Toàn công ty.',
        effect: 'Khi ghi khoản sau khi lưu.',
        tab: 'short-term-cash',
      },
      {
        name: 'Cảnh báo visa, hợp đồng sắp hết hạn',
        where: 'Nhắc việc. Toàn công ty.',
        effect: 'Ngay sau khi lưu.',
        tab: 'general',
      },
      {
        name: 'Thời gian giữ ảnh bàn giao',
        where: 'Ảnh của hợp đồng đã thanh lý. Toàn công ty.',
        effect: 'Hợp đồng thanh lý sau khi lưu.',
        tab: 'general',
      },
    ],
  },
  {
    title: 'Nhân sự',
    entries: [
      { name: 'Ca làm việc', where: 'Lịch và chấm công.', effect: 'Khi xếp ca sau khi lưu.', tab: 'hr', sub: 'shifts' },
      {
        name: 'Chấm công và vị trí GPS',
        where: 'Chấm vào, chấm ra.',
        effect: 'Từ lần chấm sau khi lưu.',
        tab: 'hr',
        sub: 'checkin',
      },
      {
        name: 'Ngày lễ',
        where: 'Công và bảng lương.',
        effect: 'Bảng lương chưa chốt; bản đã chốt giữ nguyên.',
        tab: 'hr',
        sub: 'holidays',
      },
      {
        name: 'Quy chuẩn vi phạm',
        where: 'Ghi vi phạm, trừ vào lương.',
        effect: 'Vi phạm ghi sau khi lưu; khoản đã ghi giữ số tiền.',
        tab: 'hr',
        sub: 'rules',
      },
    ],
  },
  {
    title: 'Thông báo Telegram',
    entries: [
      {
        name: 'Nhóm nhận tin',
        where: 'Nơi nhận tin, theo cơ sở.',
        effect: 'Tin gửi sau khi lưu.',
        tab: 'telegram',
        sub: 'groups',
      },
      {
        name: 'Thông báo tự động',
        where: 'Sự kiện nào báo cho ai. Không cấp quyền xem hay duyệt.',
        effect: 'Tin gửi sau khi lưu.',
        tab: 'telegram',
        sub: 'rules',
      },
      {
        name: 'Người nhận tin duyệt',
        where: 'Đề nghị chi, sửa chấm công, ứng lương. Quyền duyệt đặt ở Người dùng.',
        effect: 'Yêu cầu gửi sau khi lưu.',
        tab: 'telegram',
        sub: 'approval',
      },
    ],
  },
]

/** Mục lục các quy tắc: mỗi quy tắc dùng ở đâu, có hiệu lực khi nào và sửa ở mục nào. */
export function SettingsIndex({
  tabs,
  onOpen,
  canViewUsers,
}: {
  tabs: ReadonlySet<string>
  onOpen: (tab: string, sub?: string) => void
  canViewUsers: boolean
}) {
  return (
    <div className="max-w-4xl space-y-4">
      <p className="text-sm text-muted-foreground">
        Chọn một quy tắc để mở trình sửa. Quyền xem và quyền duyệt của từng người đặt ở{' '}
        {canViewUsers ? (
          <Link prefetch={false} href="/users" className="font-medium text-primary underline underline-offset-2">
            Người dùng &amp; quyền
          </Link>
        ) : (
          'Người dùng & quyền'
        )}
        .
      </p>
      {GROUPS.map((group) => (
        <section key={group.title} aria-label={group.title} className="space-y-1.5">
          <h2 className="text-[13px] font-semibold text-muted-foreground">{group.title}</h2>
          <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70 bg-card">
            {group.entries
              .filter((entry) => tabs.has(entry.tab))
              .map((entry) => (
                <li key={entry.name}>
                  <button
                    type="button"
                    onClick={() => onOpen(entry.tab, entry.sub)}
                    className="grid w-full cursor-pointer gap-x-4 gap-y-0.5 px-4 py-3 text-left hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset sm:grid-cols-[14rem_minmax(0,1fr)]"
                  >
                    <span className="text-sm font-medium text-foreground">{entry.name}</span>
                    {/* Điện thoại chỉ giữ một dòng nơi áp dụng; thời điểm hiệu lực xem khi mở rộng hơn. */}
                    <span className="text-[13px] text-muted-foreground max-sm:truncate">
                      {entry.where} <span className="block max-sm:hidden">Hiệu lực: {entry.effect}</span>
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
