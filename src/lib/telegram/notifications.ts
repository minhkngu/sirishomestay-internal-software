import { formatDateVN } from '@/domain/dates'
import { INCIDENT_PRIORITY_LABELS, INCIDENT_STATUS_LABELS, type IncidentPriority } from '@/domain/incident-labels'
import { formatVND } from '@/domain/money'
import { PAYMENT_METHOD_LABELS } from '@/domain/payment-labels'
import type { IncidentStatus } from '@/domain/statuses'
import { buildTelegramDeepLink } from './inline'

export type TelegramNotificationEventType =
  | 'incident_created'
  | 'incident_updated'
  | 'invoice_payment'
  | 'cashbook_expense'
  | 'finance_cash'
  | 'short_term_cash'
  | 'short_term_cash_report'
  | 'payroll_disbursed'
  | 'schedule_published'
  | 'salary_advance_paid'
  | 'payment_request'
  | 'attendance_request'
  | 'salary_advance_request'
  | 'leave_created'
  | 'leave_deleted'
  | 'housekeeping_today'
  | 'housekeeping_tomorrow'
  | 'finance_daily_summary'
  | 'custom_scheduled'
  | 'custom_button'

export type TelegramRealtimeEventType =
  | 'incident_created'
  | 'incident_updated'
  | 'invoice_payment'
  | 'cashbook_expense'
  | 'finance_cash'
  | 'short_term_cash'
  | 'short_term_cash_report'
  | 'payroll_disbursed'
  | 'schedule_published'
  | 'salary_advance_paid'
  | 'payment_request'
  | 'attendance_request'
  | 'salary_advance_request'
  | 'leave_created'
  | 'leave_deleted'

export type TelegramScheduledEventType =
  'housekeeping_today' | 'housekeeping_tomorrow' | 'finance_daily_summary' | 'custom_scheduled'

export type TelegramTemplateVar = {
  key: string
  label: string
  sample: string
}

export type TelegramEventMeta = {
  code: TelegramNotificationEventType
  label: string
  description: string
  mode: 'realtime' | 'manual' | 'scheduled'
  defaultScheduleTime?: string
  category: 'incidents' | 'finance' | 'housekeeping' | 'general'
  defaultTemplate: string
  variables: TelegramTemplateVar[]
}

const INCIDENT_VARS: TelegramTemplateVar[] = [
  { key: 'tieu_de', label: 'Tiêu đề sự cố', sample: 'Rò nước điều hoà' },
  { key: 'vi_tri', label: 'Cơ sở · Phòng', sample: 'Thảo Điền · P.302' },
  { key: 'trang_thai', label: 'Trạng thái', sample: 'Mới' },
  { key: 'muc_do', label: 'Mức độ', sample: 'Ưu tiên cao' },
  { key: 'phu_trach', label: 'Người xử lý (nhân viên và người ngoài)', sample: 'Kỹ thuật A, Thợ Hùng (bên ngoài)' },
  { key: 'nguoi_thuc_hien', label: 'Người bấm báo hoặc cập nhật trong Siris', sample: 'Lễ tân An' },
  { key: 'mo_ta', label: 'Mô tả', sample: 'Nước chảy xuống sàn phòng khách.' },
]

const PAYMENT_REQUEST_TEMPLATE =
  '💳 <b>{{tieu_de_tin}}</b>\n📌 {{ma}} · <b>{{noi_dung}}</b>\n🏷 {{loai}} · {{co_so}}\n\n{{cac_khoan}}\n\n💰 Tổng: <b>{{so_tien}}</b>\n👥 Người nhận: {{nguoi_nhan}}\n👤 Người gửi: {{nguoi_gui}}\n📝 {{ghi_chu}}'

const PAYMENT_REQUEST_VARS: TelegramTemplateVar[] = [
  { key: 'tieu_de_tin', label: 'Dòng đầu theo từng lúc', sample: 'CHỜ DUYỆT CHI' },
  { key: 'ma', label: 'Mã phiếu', sample: 'YC-0001' },
  { key: 'noi_dung', label: 'Nội dung', sample: 'Sửa chữa: Rò nước điều hoà' },
  { key: 'loai', label: 'Loại khoản', sample: 'Sửa chữa, Mua hàng' },
  {
    key: 'cac_khoan',
    label: 'Từng khoản: nội dung, ngày, số tiền',
    sample: '1. Sự cố: Rò nước\n📅 08/12/2026 · 💰 850.000 ₫\n2. Bảo trì: Điều hoà\n📅 05/12/2026 · 💰 1.200.000 ₫',
  },
  { key: 'nguoi_nhan', label: 'Người nhận tiền', sample: 'Anh Năm' },
  { key: 'co_so', label: 'Cơ sở', sample: 'Thảo Điền' },
  { key: 'so_tien', label: 'Số tiền', sample: '850.000 ₫' },
  { key: 'nguoi_gui', label: 'Người gửi', sample: 'Lễ tân An' },
  { key: 'ghi_chu', label: 'Ghi chú, lý do', sample: 'Đã có báo giá' },
]

export const TELEGRAM_NOTIFICATION_EVENTS: TelegramEventMeta[] = [
  {
    code: 'incident_created',
    label: 'Sự cố mới',
    description: 'Báo ngay khi có sự cố mới được tạo',
    mode: 'realtime',
    category: 'incidents',
    defaultTemplate:
      '🚨 <b>SỰ CỐ MỚI</b>\n📌 <b>{{tieu_de}}</b>\n🏢 Vị trí: {{vi_tri}}\n📊 Trạng thái: <b>{{trang_thai}}</b> · Mức độ: {{muc_do}}\n🛠 Người xử lý: {{phu_trach}}\n👤 Người báo: {{nguoi_thuc_hien}}\n📝 {{mo_ta}}',
    variables: INCIDENT_VARS,
  },
  {
    code: 'incident_updated',
    label: 'Cập nhật sự cố',
    description: 'Báo ngay khi sự cố đổi trạng thái hoặc nhận xử lý',
    mode: 'realtime',
    category: 'incidents',
    defaultTemplate:
      '🔄 <b>CẬP NHẬT SỰ CỐ</b>\n📌 <b>{{tieu_de}}</b>\n🏢 Vị trí: {{vi_tri}}\n📊 Trạng thái: <b>{{trang_thai}}</b> · Mức độ: {{muc_do}}\n🛠 Người xử lý: {{phu_trach}}\n👤 Người cập nhật: {{nguoi_thuc_hien}}\n📝 {{mo_ta}}',
    variables: INCIDENT_VARS,
  },
  {
    code: 'invoice_payment',
    label: 'Thu tiền hoá đơn',
    description: 'Báo ngay khi ghi nhận khoản thu hoá đơn dài hạn',
    mode: 'realtime',
    category: 'finance',
    defaultTemplate:
      '💰 <b>THU TIỀN HOÁ ĐƠN</b>\n🧾 <b>{{ma_hoa_don}}</b> · {{vi_tri}}\n👤 Khách thuê: {{khach_thue}}\n💵 Số tiền: <b>{{so_tien}}</b> ({{phuong_thuc}})\n📅 Ngày thu: {{ngay_thu}}\n{{trang_thai_no}}\n🧑‍💼 Người ghi: {{nguoi_ghi}}\n📝 {{ghi_chu}}',
    variables: [
      { key: 'ma_hoa_don', label: 'Mã HĐ / hoá đơn', sample: 'HD-302' },
      { key: 'vi_tri', label: 'Cơ sở · Phòng', sample: 'Thảo Điền · P.302' },
      { key: 'khach_thue', label: 'Khách thuê', sample: 'Nguyễn Văn An' },
      { key: 'so_tien', label: 'Số tiền thu', sample: '8.500.000 ₫' },
      { key: 'phuong_thuc', label: 'Phương thức', sample: 'Chuyển khoản' },
      { key: 'ngay_thu', label: 'Ngày thu', sample: '07/12/2026' },
      { key: 'con_no', label: 'Số tiền còn nợ', sample: '0 ₫' },
      { key: 'trang_thai_no', label: 'Trạng thái công nợ', sample: '✅ Đã thu đủ hoá đơn' },
      { key: 'nguoi_ghi', label: 'Người ghi nhận', sample: 'Kế toán Lan' },
      { key: 'ghi_chu', label: 'Ghi chú', sample: 'Thu tiền tháng 12' },
    ],
  },
  {
    code: 'cashbook_expense',
    label: 'Phiếu chi dài hạn',
    description: 'Báo ngay khi tạo khoản chi trong sổ thu chi',
    mode: 'realtime',
    category: 'finance',
    defaultTemplate:
      '💸 <b>PHIẾU CHI DÀI HẠN</b>\n🏢 Cơ sở: {{co_so}}\n🏷 Hạng mục: <b>{{hang_muc}}</b>\n💵 Số tiền: <b>{{so_tien}}</b>\n📅 Ngày chi: {{ngay_chi}}\n🧑‍💼 Người ghi: {{nguoi_ghi}}\n📝 {{ghi_chu}}',
    variables: [
      { key: 'co_so', label: 'Cơ sở', sample: 'Thảo Điền' },
      { key: 'hang_muc', label: 'Hạng mục chi', sample: 'Sửa chữa điện nước' },
      { key: 'so_tien', label: 'Số tiền chi', sample: '450.000 ₫' },
      { key: 'ngay_chi', label: 'Ngày chi', sample: '07/12/2026' },
      { key: 'nguoi_ghi', label: 'Người ghi', sample: 'Kế toán Lan' },
      { key: 'ghi_chu', label: 'Ghi chú', sample: 'Thay van nước P.302' },
    ],
  },
  {
    code: 'finance_cash',
    label: 'Quỹ kế toán',
    description: 'Báo ngay khi kế toán nạp tiền, rút tiền hoặc xoá dòng nạp, rút trong quỹ kế toán',
    mode: 'realtime',
    category: 'finance',
    defaultTemplate:
      '🏦 <b>QUỸ KẾ TOÁN · {{loai_giao_dich}}</b>\n💵 Số tiền: <b>{{so_tien}}</b>\n💰 Số dư hiện tại: <b>{{so_du}}</b>\n📅 Ngày: {{ngay}}\n🧑‍💼 Thực hiện: {{nguoi_thuc_hien}}\n📝 {{ghi_chu}}',
    variables: [
      { key: 'loai_giao_dich', label: 'Loại giao dịch', sample: 'Nạp tiền vào' },
      { key: 'so_tien', label: 'Số tiền', sample: '10.000.000 ₫' },
      { key: 'so_du', label: 'Số dư quỹ sau giao dịch', sample: '28.500.000 ₫' },
      { key: 'ngay', label: 'Ngày giao dịch', sample: '07/12/2026' },
      { key: 'nguoi_thuc_hien', label: 'Người thực hiện', sample: 'Kế toán Lan' },
      { key: 'ghi_chu', label: 'Ghi chú', sample: 'Nạp quỹ đầu tháng' },
    ],
  },
  {
    code: 'short_term_cash',
    label: 'Quỹ tiền mặt ngắn hạn',
    description: 'Báo ngay khi có thu/chi, thu hộp tiền hoặc hoàn ứng quỹ ngắn hạn',
    mode: 'realtime',
    category: 'finance',
    defaultTemplate:
      '💵 <b>QUỸ TIỀN MẶT NGẮN HẠN · {{loai_giao_dich}}</b>\n🏢 Cơ sở: {{co_so}} · Phòng: {{phong}}\n🏷 Danh mục: {{danh_muc}}\n💰 Số tiền: <b>{{so_tien}}</b>\n🏦 Tổng quỹ hiện tại: <b>{{tong_quy_hien_tai}}</b>\n📅 Ngày: {{ngay}}\n🧑‍💼 Thực hiện: {{nguoi_thuc_hien}}\n📝 {{ghi_chu}}',
    variables: [
      { key: 'loai_giao_dich', label: 'Loại giao dịch', sample: 'Thu hộp tiền mặt' },
      { key: 'co_so', label: 'Cơ sở', sample: 'Thảo Điền' },
      { key: 'phong', label: 'Phòng', sample: 'P.302' },
      { key: 'danh_muc', label: 'Danh mục', sample: 'Tiền phòng ngắn hạn' },
      { key: 'so_tien', label: 'Số tiền', sample: '2.400.000 ₫' },
      { key: 'tong_quy_hien_tai', label: 'Tổng quỹ hiện tại', sample: '18.650.000 ₫' },
      { key: 'ngay', label: 'Ngày giao dịch', sample: '07/12/2026' },
      { key: 'nguoi_thuc_hien', label: 'Người thực hiện', sample: 'Hân' },
      { key: 'ghi_chu', label: 'Ghi chú', sample: 'Thu hộp tiền cuối ca' },
    ],
  },
  {
    code: 'short_term_cash_report',
    label: 'Báo quỹ cuối ca (trang Quỹ tiền mặt)',
    description: 'Bật nút Báo cuối ca ở trang Quỹ tiền mặt: nhân viên nhập tiền đếm trong két rồi gửi vào nhóm đã chọn',
    mode: 'manual',
    category: 'finance',
    defaultTemplate:
      '🧾 <b>BÁO QUỸ CUỐI CA</b> · {{ngay_gio}}\n🏦 Tồn quỹ theo sổ: <b>{{ton_quy_so_sach}}</b>\n📦 Tiền trong hộp (chưa nộp quỹ): {{tien_trong_hop}}\n🔐 Tiền trong két (đếm thực tế): <b>{{tien_trong_ket}}</b>\n{{chenh_lech}}\n🧑‍💼 Người báo: {{nguoi_bao}}\n📝 {{ghi_chu}}',
    variables: [
      { key: 'ngay_gio', label: 'Ngày giờ báo', sample: '07/12/2026 21:30' },
      { key: 'ton_quy_so_sach', label: 'Tồn quỹ theo sổ', sample: '18.650.000 ₫' },
      { key: 'tien_trong_hop', label: 'Tiền trong hộp', sample: '2.400.000 ₫' },
      { key: 'tien_trong_ket', label: 'Tiền trong két đếm được', sample: '18.650.000 ₫' },
      { key: 'chenh_lech', label: 'Dòng chênh lệch', sample: '✅ Khớp sổ quỹ' },
      { key: 'nguoi_bao', label: 'Người báo', sample: 'Hân' },
      { key: 'ghi_chu', label: 'Ghi chú', sample: 'Đã khoá két' },
    ],
  },
  {
    code: 'payment_request',
    label: 'Yêu cầu thanh toán',
    description:
      'Đợt thanh toán sửa chữa, mua hàng, hoàn ứng. Người nhận và mẫu tin từng lúc chỉnh ở Cài đặt, Telegram & Duyệt, Duyệt đề nghị chi',
    mode: 'realtime',
    category: 'finance',
    defaultTemplate: PAYMENT_REQUEST_TEMPLATE,
    variables: PAYMENT_REQUEST_VARS,
  },
  {
    code: 'attendance_request',
    label: 'Yêu cầu sửa chấm công',
    description: 'Nhân viên xin sửa hoặc bổ sung chấm công, kèm ảnh và nút Duyệt, Từ chối',
    mode: 'realtime',
    category: 'general',
    defaultTemplate:
      '🕒 <b>YÊU CẦU SỬA CHẤM CÔNG</b>\n👤 {{nhan_vien}} · {{loai}}\n❌ Đang ghi: {{ngay_gio_sai}}\n✅ Đề nghị: <b>{{ngay_gio_dung}}</b>\n🗓 Ca: {{ca}}\n📝 {{ly_do}}',
    variables: [
      { key: 'nhan_vien', label: 'Nhân viên', sample: 'Nguyễn Thị Lan' },
      { key: 'loai', label: 'Loại', sample: 'Sai ngày, giờ' },
      { key: 'ngay_gio_sai', label: 'Ngày giờ đang ghi', sample: '08/12/2026 · 08:15 – --:--' },
      { key: 'ngay_gio_dung', label: 'Ngày giờ đúng', sample: '08/12/2026 · 08:00 – 16:00' },
      { key: 'ca', label: 'Ca', sample: 'Sáng 08:00–16:00' },
      { key: 'ly_do', label: 'Lý do', sample: 'Quên bấm Ra ca' },
    ],
  },
  {
    code: 'salary_advance_request',
    label: 'Yêu cầu ứng lương',
    description: 'Nhân viên gửi yêu cầu ứng lương, kèm nút Duyệt, Từ chối cho người duyệt',
    mode: 'realtime',
    category: 'finance',
    defaultTemplate:
      '💸 <b>YÊU CẦU ỨNG LƯƠNG</b>\n👤 {{nhan_vien}}\n💰 <b>{{so_tien}}</b> · {{hinh_thuc}}\n📅 Cần ngày: {{ngay_can}}\n📝 {{ly_do}}',
    variables: [
      { key: 'nhan_vien', label: 'Nhân viên', sample: 'Nguyễn Thị Lan' },
      { key: 'so_tien', label: 'Số tiền', sample: '2.000.000 ₫' },
      { key: 'hinh_thuc', label: 'Hình thức nhận', sample: 'Chuyển khoản' },
      { key: 'ngay_can', label: 'Ngày cần', sample: '24/12/2026' },
      { key: 'ly_do', label: 'Lý do', sample: 'Việc gia đình' },
    ],
  },
  {
    code: 'leave_created',
    label: 'Thêm ngày nghỉ nhân viên',
    description: 'Báo ngay khi có người thêm một ngày nghỉ của nhân viên ở trang Ngày nghỉ',
    mode: 'realtime',
    category: 'general',
    defaultTemplate:
      '🏖 <b>Đã thêm ngày nghỉ cho {{nhan_vien}}</b>\n📅 Ngày nghỉ: <b>{{ngay}}</b>\n🗓 Ca: {{ca}}\n📌 Loại nghỉ: {{loai_nghi}}\n📝 Ghi chú: {{ghi_chu}}\n✍️ Người ghi: {{nguoi_thuc_hien}}',
    variables: [
      { key: 'nhan_vien', label: 'Nhân viên', sample: 'Nguyễn Thị Lan' },
      { key: 'loai_nghi', label: 'Loại nghỉ', sample: 'Nghỉ không lương' },
      { key: 'ngay', label: 'Ngày nghỉ', sample: '12/12/2026' },
      { key: 'ca', label: 'Ca nghỉ', sample: '08:00–16:00' },
      { key: 'nguoi_thuc_hien', label: 'Người thực hiện', sample: 'Admin' },
      { key: 'ghi_chu', label: 'Ghi chú', sample: 'Việc gia đình' },
    ],
  },
  {
    code: 'leave_deleted',
    label: 'Xoá ngày nghỉ nhân viên',
    description: 'Báo ngay khi có người xoá một ngày nghỉ của nhân viên ở trang Ngày nghỉ',
    mode: 'realtime',
    category: 'general',
    defaultTemplate:
      '↩️ <b>Đã xoá ngày nghỉ của {{nhan_vien}}</b>\n📅 Ngày đã xoá: <b>{{ngay}}</b>\n🗓 Ca: {{ca}}\n📌 Loại nghỉ: {{loai_nghi}}\n✍️ Người xoá: {{nguoi_thuc_hien}}\nNgày này không còn tính là ngày nghỉ.',
    variables: [
      { key: 'nhan_vien', label: 'Nhân viên', sample: 'Nguyễn Thị Lan' },
      { key: 'loai_nghi', label: 'Loại nghỉ', sample: 'Nghỉ không lương' },
      { key: 'ngay', label: 'Ngày nghỉ', sample: '12/12/2026' },
      { key: 'ca', label: 'Ca nghỉ', sample: '08:00–16:00' },
      { key: 'nguoi_thuc_hien', label: 'Người thực hiện', sample: 'Admin' },
      { key: 'ghi_chu', label: 'Ghi chú', sample: 'Việc gia đình' },
    ],
  },
  {
    code: 'payroll_disbursed',
    label: 'Nút Báo chi lương (tab Bảng lương)',
    description: 'Bật nút Báo chi lương ở Bảng lương và gửi thông báo vào nhóm đã chọn',
    mode: 'manual',
    category: 'finance',
    defaultTemplate:
      '💸 <b>BÁO CHI LƯƠNG THÁNG {{thang}}</b>\n👥 Tổng nhân sự: <b>{{so_nhan_su}}</b> người\n💰 Tổng thực chi: <b>{{tong_chi}}</b>\n\n<b>📋 Danh sách chi tiết:</b>\n{{chi_tiet_nhan_vien}}\n🧑‍💼 Người báo: {{nguoi_bao}}\n📝 {{ghi_chu}}',
    variables: [
      { key: 'thang', label: 'Tháng lương', sample: '12/2026' },
      { key: 'so_nhan_su', label: 'Số nhân sự', sample: '8' },
      { key: 'tong_chi', label: 'Tổng thực chi', sample: '64.500.000 ₫' },
      {
        key: 'chi_tiet_nhan_vien',
        label: 'Danh sách tên chi tiết',
        sample:
          '• Buồng phòng (2 · 16.500.000 ₫):\n  - Nguyễn Thị Lan: 8.500.000 ₫\n  - Phạm Thị Mai: 8.000.000 ₫\n• Kỹ thuật (2 · 18.500.000 ₫):\n  - Trần Văn Hùng: 9.500.000 ₫\n  - Lê Minh Tuấn: 9.000.000 ₫',
      },
      {
        key: 'chi_tiet_bo_phan',
        label: 'Chi tiết theo bộ phận',
        sample: '• Buồng phòng (4): 32.000.000 ₫\n• Kỹ thuật (2): 18.500.000 ₫',
      },
      { key: 'nguoi_bao', label: 'Người báo', sample: 'Admin' },
      { key: 'ghi_chu', label: 'Ghi chú', sample: 'Đã chuyển khoản lương đợt 1' },
    ],
  },
  {
    code: 'salary_advance_paid',
    label: 'Nút Báo ứng lương và Đã chi (trang Ứng lương)',
    description:
      'Nút Báo ứng lương và nút Đã chi từng khoản ở trang Ứng lương gửi danh sách khoản ứng đang xem vào nhóm đã chọn ở đây',
    mode: 'manual',
    category: 'finance',
    defaultTemplate:
      '💸 <b>{{tieu_de}}</b>\n🧾 Số khoản: <b>{{so_khoan}}</b>\n💰 {{nhan_tong}}: <b>{{tong_chi}}</b>\n\n<b>📋 Chi tiết:</b>\n{{chi_tiet}}\n🧑‍💼 Người báo: {{nguoi_bao}}\n📝 {{ghi_chu}}',
    variables: [
      { key: 'tieu_de', label: 'Tiêu đề tin', sample: 'ỨNG LƯƠNG THÁNG 12/2026 · CẦN CHI' },
      { key: 'thang', label: 'Tháng', sample: '12/2026' },
      { key: 'nhan_tong', label: 'Nhãn tổng tiền', sample: 'Tổng cần chi' },
      { key: 'so_khoan', label: 'Số khoản ứng', sample: '2' },
      { key: 'tong_chi', label: 'Tổng tiền các khoản ứng', sample: '5.000.000 ₫' },
      {
        key: 'chi_tiet',
        label: 'Danh sách khoản ứng',
        sample:
          '• 05/12/2026 · Trần Thị Mai: 3.000.000 ₫ (Tiền mặt)\n• 08/12/2026 · Lê Thị Hoa: 2.000.000 ₫ (Chuyển khoản)',
      },
      { key: 'nguoi_bao', label: 'Người báo', sample: 'Admin' },
      { key: 'ghi_chu', label: 'Ghi chú', sample: 'Đã chi ứng đợt 1' },
    ],
  },
  {
    code: 'schedule_published',
    label: 'Nút Báo lịch (trang Lịch & chấm công)',
    description:
      'Bật nút Báo lịch ở Lịch & chấm công: báo lịch làm việc của tháng đang xem đã xếp xong vào nhóm đã chọn',
    mode: 'manual',
    category: 'general',
    defaultTemplate:
      '📅 <b>LỊCH LÀM VIỆC THÁNG {{thang}} ĐÃ XẾP XONG</b>\n👥 Nhân sự có ca: <b>{{so_nhan_su}}</b> người · <b>{{so_ca}}</b> ca\n\n{{danh_sach}}\n🧑‍💼 Người báo: {{nguoi_bao}}\n📝 {{ghi_chu}}',
    variables: [
      { key: 'thang', label: 'Tháng', sample: '12/2026' },
      { key: 'so_nhan_su', label: 'Số nhân sự có ca', sample: '8' },
      { key: 'so_ca', label: 'Tổng số ca', sample: '184' },
      { key: 'danh_sach', label: 'Số ca từng người', sample: '• Nguyễn Thị Lan: 26 ca\n• Phạm Thị Mai: 24 ca' },
      { key: 'nguoi_bao', label: 'Người báo', sample: 'Admin' },
      { key: 'ghi_chu', label: 'Ghi chú', sample: 'Cần đổi ca thì báo quản lý' },
    ],
  },
  {
    code: 'housekeeping_today',
    label: 'Nhắc lịch dọn phòng hôm nay',
    description: 'Tổng hợp danh sách phòng cần dọn trong ngày theo giờ hẹn',
    mode: 'scheduled',
    defaultScheduleTime: '07:30',
    category: 'housekeeping',
    defaultTemplate:
      '🧹 <b>LỊCH DỌN PHÒNG {{ngay_label}} ({{ngay}})</b>\nTổng cộng: <b>{{so_phong}}</b> phòng\n\n{{danh_sach_phong}}',
    variables: [
      { key: 'ngay_label', label: 'Nhãn ngày', sample: 'HÔM NAY' },
      { key: 'ngay', label: 'Ngày (dd/mm/yyyy)', sample: '07/12/2026' },
      { key: 'so_phong', label: 'Tổng số phòng', sample: '3' },
      {
        key: 'danh_sach_phong',
        label: 'Danh sách phòng cần dọn',
        sample:
          '• <b>Thảo Điền · P.201</b> — Định kỳ (Chờ dọn) · 👤 Cô Lan\n• <b>Thảo Điền · P.305</b> — Thủ công (Chờ dọn)',
      },
    ],
  },
  {
    code: 'housekeeping_tomorrow',
    label: 'Nhắc lịch dọn phòng ngày mai',
    description: 'Tổng hợp danh sách phòng cần dọn ngày mai vào chiều hôm trước',
    mode: 'scheduled',
    defaultScheduleTime: '17:00',
    category: 'housekeeping',
    defaultTemplate:
      '🧹 <b>LỊCH DỌN PHÒNG {{ngay_label}} ({{ngay}})</b>\nTổng cộng: <b>{{so_phong}}</b> phòng\n\n{{danh_sach_phong}}',
    variables: [
      { key: 'ngay_label', label: 'Nhãn ngày', sample: 'NGÀY MAI' },
      { key: 'ngay', label: 'Ngày (dd/mm/yyyy)', sample: '08/12/2026' },
      { key: 'so_phong', label: 'Tổng số phòng', sample: '2' },
      {
        key: 'danh_sach_phong',
        label: 'Danh sách phòng cần dọn',
        sample: '• <b>Thảo Điền · P.102</b> — Định kỳ (Chờ dọn) · 👤 Cô Lan',
      },
    ],
  },
  {
    code: 'finance_daily_summary',
    label: 'Tổng kết tài chính cuối ngày',
    description: 'Tổng hợp thu/chi trong ngày (dài hạn & ngắn hạn) và công nợ quá hạn',
    mode: 'scheduled',
    defaultScheduleTime: '20:00',
    category: 'finance',
    defaultTemplate:
      '📊 <b>TỔNG KẾT TÀI CHÍNH NGÀY {{ngay}}</b>\n\n💰 <b>Dài hạn:</b>\n• Thu hoá đơn ({{so_luot_thu}} lượt): <b>{{tong_thu_hoa_don}}</b>\n• Phiếu chi ({{so_phieu_chi}} phiếu): <b>{{tong_chi_dai_han}}</b>\n\n💵 <b>Quỹ ngắn hạn:</b>\n• Thu trong ngày: <b>{{thu_ngan_han}}</b>\n• Chi trong ngày: <b>{{chi_ngan_han}}</b>\n\n🔴 Công nợ hoá đơn quá hạn hiện tại: <b>{{cong_no_qua_han}}</b>',
    variables: [
      { key: 'ngay', label: 'Ngày tổng kết', sample: '07/12/2026' },
      { key: 'so_luot_thu', label: 'Số lượt thu HĐ', sample: '4' },
      { key: 'tong_thu_hoa_don', label: 'Tổng thu hoá đơn', sample: '24.500.000 ₫' },
      { key: 'so_phieu_chi', label: 'Số phiếu chi dài hạn', sample: '2' },
      { key: 'tong_chi_dai_han', label: 'Tổng chi dài hạn', sample: '1.200.000 ₫' },
      { key: 'thu_ngan_han', label: 'Thu quỹ ngắn hạn', sample: '3.600.000 ₫' },
      { key: 'chi_ngan_han', label: 'Chi quỹ ngắn hạn', sample: '450.000 ₫' },
      { key: 'cong_no_qua_han', label: 'Công nợ quá hạn', sample: '5.000.000 ₫' },
    ],
  },
  {
    code: 'custom_scheduled',
    label: 'Thông báo tuỳ chỉnh theo giờ',
    description:
      'Gửi nội dung thông báo bất kỳ tới nhóm hoặc topic Telegram vào giờ hẹn (hàng ngày, theo thứ hoặc một lần)',
    mode: 'scheduled',
    defaultScheduleTime: '09:00',
    category: 'general',
    defaultTemplate: '📢 <b>THÔNG BÁO</b> ({{ngay}})\n\nNhập nội dung thông báo...',
    variables: [
      { key: 'ngay', label: 'Ngày gửi (dd/mm/yyyy)', sample: '10/12/2026' },
      { key: 'thu', label: 'Thứ trong tuần', sample: 'Thứ Năm' },
      { key: 'gio', label: 'Giờ hẹn gửi', sample: '09:00' },
    ],
  },
  {
    code: 'custom_button',
    label: 'Nút gửi tay do bạn tạo',
    description:
      'Nút tạo ở Cài đặt, Telegram & Duyệt, Nhóm nhận tin: soạn sẵn nội dung và nơi nhận, khi cần thì bấm Gửi',
    mode: 'manual',
    category: 'general',
    defaultTemplate: '📢 <b>THÔNG BÁO</b> ({{ngay}})\n\nNhập nội dung thông báo...',
    variables: [
      { key: 'ngay', label: 'Ngày bấm gửi (dd/mm/yyyy)', sample: '10/12/2026' },
      { key: 'thu', label: 'Thứ trong tuần', sample: 'Thứ Năm' },
      { key: 'gio', label: 'Giờ bấm gửi', sample: '09:00' },
    ],
  },
]

/** Nút gửi tay do người dùng tự tạo ở Cài đặt: mỗi nút là một quy tắc riêng, có tên, nội dung và nơi nhận. */
export const TELEGRAM_CUSTOM_BUTTON_EVENT = 'custom_button' as const

/** Loại tin mà người dùng tự soạn nội dung (bắt buộc có mẫu tin, không theo cơ sở). */
export function isCustomMessageEvent(eventType: string): boolean {
  return eventType === 'custom_scheduled' || eventType === TELEGRAM_CUSTOM_BUTTON_EVENT
}

/**
 * Loại tin có trang cấu hình riêng (nhóm nhận, người nhận, mẫu tin) ở Cài đặt, Telegram & Duyệt:
 * không hiện ở danh sách quy tắc chung để khỏi có hai nơi chỉnh cùng một loại tin.
 */
export const TELEGRAM_EVENTS_WITH_OWN_SETTINGS: readonly TelegramNotificationEventType[] = [
  'payment_request',
  'attendance_request',
]

export const TELEGRAM_EVENT_META = Object.fromEntries(TELEGRAM_NOTIFICATION_EVENTS.map((e) => [e.code, e])) as Record<
  TelegramNotificationEventType,
  TelegramEventMeta
>

export function isScheduledEventType(eventType: string): eventType is TelegramScheduledEventType {
  const meta = TELEGRAM_EVENT_META[eventType as TelegramNotificationEventType]
  return meta?.mode === 'scheduled'
}

const SCHEDULE_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const WEEKDAY_NAMES = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'] as const
const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const
const WEEKDAY_DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const

export function isRuleDueNow(
  scheduleTime: string | null | undefined,
  lastSentDate: string | null | undefined,
  nowVNDate: string,
  nowVNTime: string,
  opts?: { scheduleDate?: string | null; scheduleDays?: number[] | null },
): boolean {
  if (!scheduleTime || !SCHEDULE_TIME_RE.test(scheduleTime)) return false
  if (lastSentDate === nowVNDate) return false
  if (opts?.scheduleDate) {
    if (nowVNDate !== opts.scheduleDate) return false
  } else if (opts?.scheduleDays && opts.scheduleDays.length > 0) {
    const weekday = new Date(`${nowVNDate}T12:00:00Z`).getUTCDay()
    if (!opts.scheduleDays.includes(weekday)) return false
  }
  return nowVNTime >= scheduleTime
}

export function formatScheduleSummary(input: {
  scheduleTime?: string | null
  scheduleDate?: string | null
  scheduleDays?: number[] | null
}): string {
  const time = input.scheduleTime?.trim() || '09:00'
  if (input.scheduleDate) {
    return `${time} ngày ${formatDateVN(input.scheduleDate)} (1 lần)`
  }
  if (input.scheduleDays && input.scheduleDays.length > 0 && input.scheduleDays.length < 7) {
    const daySet = new Set(input.scheduleDays)
    const labels = WEEKDAY_DISPLAY_ORDER.filter((d) => daySet.has(d)).map((d) => WEEKDAY_SHORT[d])
    return `${time} · ${labels.join(', ')}`
  }
  return `${time} hàng ngày`
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function truncate(text: string, max: number): string {
  const clean = text.trim()
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

/** Thay biến `{{key}}` trong mẫu tin nhắn Telegram; dữ liệu đã được escape HTML an toàn. */
export function renderTelegramTemplate(
  template: string,
  vars: Record<string, string | null | undefined>,
  opts?: { rawKeys?: string[] },
): string {
  const rawSet = new Set(opts?.rawKeys ?? [])
  const rendered = template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    const val = vars[key]
    if (val === undefined || val === null || val === '') return ''
    return rawSet.has(key) ? String(val) : escapeHtml(String(val))
  })
  return rendered
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function renderSamplePreview(eventType: TelegramNotificationEventType, customTemplate?: string | null): string {
  const meta = TELEGRAM_EVENT_META[eventType]
  if (!meta) return ''
  const tpl = customTemplate?.trim() ? customTemplate : meta.defaultTemplate
  const vars: Record<string, string> = {}
  for (const v of meta.variables) vars[v.key] = v.sample
  return renderTelegramTemplate(tpl, vars, { rawKeys: ['danh_sach_phong'] })
}

function deepLinkMarkup(botUsername: string | null | undefined, startParam: string, label: string) {
  const url = buildTelegramDeepLink(botUsername, startParam)
  return url ? { inline_keyboard: [[{ text: label, url }]] } : undefined
}

export function formatIncidentAlertMessage(input: {
  mode: 'created' | 'updated'
  id: string
  title: string
  status: string
  priority: string
  facilityName?: string | null
  roomCode?: string | null
  assigneeName?: string | null
  /** Người xử lý bên ngoài (thợ, đối tác) chọn từ danh bạ khi nhận xử lý. */
  contactNames?: string[]
  /** Người đang dùng Siris bấm báo hoặc cập nhật; không phải người xử lý. */
  actorName?: string | null
  description?: string | null
  botUsername?: string | null
}): { text: string; variables: Record<string, string>; replyMarkup?: unknown } {
  const header = input.mode === 'created' ? '🚨 <b>SỰ CỐ MỚI</b>' : '🔄 <b>CẬP NHẬT SỰ CỐ</b>'
  const statusLabel = INCIDENT_STATUS_LABELS[input.status as IncidentStatus] ?? input.status
  const priorityLabel = INCIDENT_PRIORITY_LABELS[input.priority as IncidentPriority] ?? input.priority
  const place = [input.facilityName, input.roomCode ? `P.${input.roomCode}` : null].filter(Boolean).join(' · ')
  const desc = input.description?.trim() ? truncate(input.description, 280) : ''
  const handlers = [input.assigneeName?.trim() || null, ...(input.contactNames ?? []).map((n) => `${n} (bên ngoài)`)]
    .filter((x): x is string => !!x)
    .join(', ')
  const lines = [
    header,
    `📌 <b>${escapeHtml(input.title)}</b>`,
    place ? `🏢 Vị trí: ${escapeHtml(place)}` : null,
    `📊 Trạng thái: <b>${escapeHtml(statusLabel)}</b> · Mức độ: ${escapeHtml(priorityLabel)}`,
    handlers ? `🛠 Người xử lý: ${escapeHtml(handlers)}` : null,
    input.actorName
      ? `👤 ${input.mode === 'created' ? 'Người báo' : 'Người cập nhật'}: ${escapeHtml(input.actorName)}`
      : null,
    desc ? `📝 ${escapeHtml(desc)}` : null,
  ].filter(Boolean)
  return {
    text: lines.join('\n'),
    variables: {
      tieu_de: input.title,
      vi_tri: place || '—',
      trang_thai: statusLabel,
      muc_do: priorityLabel,
      phu_trach: handlers || 'Chưa phân công',
      nguoi_thuc_hien: input.actorName || '—',
      mo_ta: desc || '—',
    },
    replyMarkup: deepLinkMarkup(input.botUsername, `inc_${input.id}`, 'Mở sự cố trong Siris'),
  }
}

export function formatInvoicePaymentAlertMessage(input: {
  invoiceId: string
  invoiceCode: string
  deepLinkStartParam?: string
  roomCode: string
  facilityName?: string | null
  tenantName: string
  amount: number
  method: string
  paidOn: string
  remaining: number
  actorName?: string | null
  note?: string | null
  botUsername?: string | null
}): { text: string; variables: Record<string, string>; replyMarkup?: unknown } {
  const methodLabel = PAYMENT_METHOD_LABELS[input.method as keyof typeof PAYMENT_METHOD_LABELS] ?? input.method
  const place = [input.facilityName, `P.${input.roomCode}`].filter(Boolean).join(' · ')
  const debtText = input.remaining > 0 ? `🔴 Còn nợ: ${formatVND(input.remaining)}` : '✅ Đã thu đủ hoá đơn'
  const noteText = input.note?.trim() ? truncate(input.note, 160) : ''
  const lines = [
    '💰 <b>THU TIỀN HOÁ ĐƠN</b>',
    `🧾 <b>${escapeHtml(input.invoiceCode)}</b> · ${escapeHtml(place)}`,
    `👤 Khách thuê: ${escapeHtml(input.tenantName)}`,
    `💵 Số tiền: <b>${escapeHtml(formatVND(input.amount))}</b> (${escapeHtml(methodLabel)})`,
    `📅 Ngày thu: ${escapeHtml(formatDateVN(input.paidOn))}`,
    input.remaining > 0 ? `🔴 Còn nợ: <b>${escapeHtml(formatVND(input.remaining))}</b>` : '✅ Đã thu đủ hoá đơn',
    input.actorName ? `🧑‍💼 Người ghi: ${escapeHtml(input.actorName)}` : null,
    noteText ? `📝 ${escapeHtml(noteText)}` : null,
  ].filter(Boolean)
  return {
    text: lines.join('\n'),
    variables: {
      ma_hoa_don: input.invoiceCode,
      vi_tri: place,
      khach_thue: input.tenantName,
      so_tien: formatVND(input.amount),
      phuong_thuc: methodLabel,
      ngay_thu: formatDateVN(input.paidOn),
      con_no: formatVND(Math.max(0, input.remaining)),
      trang_thai_no: debtText,
      nguoi_ghi: input.actorName || '—',
      ghi_chu: noteText || '—',
    },
    replyMarkup: deepLinkMarkup(
      input.botUsername,
      input.deepLinkStartParam ?? `inv_${input.invoiceId}`,
      input.deepLinkStartParam?.startsWith('con_') ? 'Mở hợp đồng trong Siris' : 'Mở hoá đơn trong Siris',
    ),
  }
}

export function formatExpenseAlertMessage(input: {
  facilityName?: string | null
  category: string
  amount: number
  spentOn: string
  actorName?: string | null
  note?: string | null
}): { text: string; variables: Record<string, string> } {
  const noteText = input.note?.trim() ? truncate(input.note, 180) : ''
  const lines = [
    '💸 <b>PHIẾU CHI DÀI HẠN</b>',
    input.facilityName ? `🏢 Cơ sở: ${escapeHtml(input.facilityName)}` : null,
    `🏷 Hạng mục: <b>${escapeHtml(input.category)}</b>`,
    `💵 Số tiền: <b>${escapeHtml(formatVND(input.amount))}</b>`,
    `📅 Ngày chi: ${escapeHtml(formatDateVN(input.spentOn))}`,
    input.actorName ? `🧑‍💼 Người ghi: ${escapeHtml(input.actorName)}` : null,
    noteText ? `📝 ${escapeHtml(noteText)}` : null,
  ].filter(Boolean)
  return {
    text: lines.join('\n'),
    variables: {
      co_so: input.facilityName || '—',
      hang_muc: input.category,
      so_tien: formatVND(input.amount),
      ngay_chi: formatDateVN(input.spentOn),
      nguoi_ghi: input.actorName || '—',
      ghi_chu: noteText || '—',
    },
  }
}

/** Tin quỹ kế toán: nạp, rút tiền nhập tay, hoặc xoá một dòng nạp, rút đã ghi nhầm. */
export function formatFinanceCashMessage(input: {
  action: 'added' | 'deleted'
  kind: 'topup' | 'withdraw'
  amount: number
  occurredOn: string
  balance: number
  actorName?: string | null
  note?: string | null
}): { text: string; variables: Record<string, string> } {
  const topup = input.kind === 'topup'
  const label =
    input.action === 'added'
      ? topup
        ? 'Nạp tiền vào'
        : 'Rút tiền ra'
      : topup
        ? 'Xoá dòng nạp tiền'
        : 'Xoá dòng rút tiền'
  const noteText = input.note?.trim() ? truncate(input.note, 180) : ''
  const lines = [
    `🏦 <b>QUỸ KẾ TOÁN · ${escapeHtml(label.toUpperCase())}</b>`,
    `💵 Số tiền: <b>${escapeHtml(formatVND(input.amount))}</b>`,
    `💰 Số dư hiện tại: <b>${escapeHtml(formatVND(input.balance))}</b>`,
    `📅 Ngày: ${escapeHtml(formatDateVN(input.occurredOn))}`,
    input.actorName ? `🧑‍💼 Thực hiện: ${escapeHtml(input.actorName)}` : null,
    noteText ? `📝 ${escapeHtml(noteText)}` : null,
  ].filter(Boolean)
  return {
    text: lines.join('\n'),
    variables: {
      loai_giao_dich: label,
      so_tien: formatVND(input.amount),
      so_du: formatVND(input.balance),
      ngay: formatDateVN(input.occurredOn),
      nguoi_thuc_hien: input.actorName || '—',
      ghi_chu: noteText || '—',
    },
  }
}

const CASH_TX_LABEL: Record<string, string> = {
  cash_in: 'Thu quỹ ngắn hạn',
  cash_out: 'Chi quỹ ngắn hạn',
  staff_advance: 'Tạm ứng nhân viên',
  fund_topup: 'Nạp quỹ ngắn hạn',
  fund_withdraw: 'Rút quỹ ngắn hạn',
  in: 'Thu quỹ ngắn hạn',
  out: 'Chi quỹ ngắn hạn',
  collect_box: 'Thu hộp tiền mặt',
  reimburse: 'Hoàn ứng nhân viên',
  return_change: 'Hoàn tiền thừa',
}

export function formatShortTermCashAlertMessage(input: {
  kindLabel?: string
  direction?: string | null
  facilityName?: string | null
  roomCode?: string | null
  categoryName?: string | null
  amount: number
  currentBalance?: number | null
  occurredOn?: string | null
  actorName?: string | null
  note?: string | null
}): { text: string; variables: Record<string, string> } {
  const title = input.kindLabel ?? (input.direction ? CASH_TX_LABEL[input.direction] : null) ?? 'Giao dịch quỹ ngắn hạn'
  const noteText = input.note?.trim() ? truncate(input.note, 180) : ''
  const dateText = input.occurredOn ? formatDateVN(input.occurredOn) : '—'
  const roomLabel = input.roomCode ? (input.roomCode.startsWith('P.') ? input.roomCode : `P.${input.roomCode}`) : null
  const balanceText = input.currentBalance != null ? formatVND(input.currentBalance) : null
  const locationLine =
    input.facilityName && roomLabel
      ? `🏢 Cơ sở: ${escapeHtml(input.facilityName)} · Phòng: ${escapeHtml(roomLabel)}`
      : input.facilityName
        ? `🏢 Cơ sở: ${escapeHtml(input.facilityName)}`
        : roomLabel
          ? `🚪 Phòng: ${escapeHtml(roomLabel)}`
          : null
  const lines = [
    `💵 <b>QUỸ TIỀN MẶT NGẮN HẠN · ${escapeHtml(title)}</b>`,
    locationLine,
    input.categoryName ? `🏷 Danh mục: ${escapeHtml(input.categoryName)}` : null,
    `💰 Số tiền: <b>${escapeHtml(formatVND(input.amount))}</b>`,
    balanceText ? `🏦 Tổng quỹ hiện tại: <b>${escapeHtml(balanceText)}</b>` : null,
    input.occurredOn ? `📅 Ngày: ${escapeHtml(dateText)}` : null,
    input.actorName ? `🧑‍💼 Thực hiện: ${escapeHtml(input.actorName)}` : null,
    noteText ? `📝 ${escapeHtml(noteText)}` : null,
  ].filter(Boolean)
  return {
    text: lines.join('\n'),
    variables: {
      loai_giao_dich: title,
      co_so: input.facilityName || '—',
      phong: roomLabel || '—',
      danh_muc: input.categoryName || '—',
      so_tien: formatVND(input.amount),
      tong_quy_hien_tai: balanceText || '—',
      ngay: dateText,
      nguoi_thuc_hien: input.actorName || '—',
      ghi_chu: noteText || '—',
    },
  }
}

/** Báo cuối ca: tiền đếm thực tế trong két so với tồn quỹ theo sổ. Chênh lệch = két trừ tồn quỹ. */
export function formatShortTermCashShiftReportMessage(input: {
  bookBalance: number
  inBoxTotal: number
  drawerCash: number
  reportedAt: string
  actorName?: string | null
  note?: string | null
}): { text: string; variables: Record<string, string> } {
  const diff = input.drawerCash - input.bookBalance
  const diffLine =
    diff === 0
      ? '✅ Khớp sổ quỹ'
      : diff > 0
        ? `⚠️ Thừa so với sổ: <b>${escapeHtml(formatVND(diff))}</b>`
        : `🔴 Thiếu so với sổ: <b>${escapeHtml(formatVND(-diff))}</b>`
  const noteText = input.note?.trim() ? truncate(input.note, 300) : ''
  const variables = {
    ngay_gio: input.reportedAt,
    ton_quy_so_sach: formatVND(input.bookBalance),
    tien_trong_hop: formatVND(input.inBoxTotal),
    tien_trong_ket: formatVND(input.drawerCash),
    chenh_lech: diffLine,
    nguoi_bao: input.actorName || '—',
    ghi_chu: noteText || '—',
  }
  const lines = [
    `🧾 <b>BÁO QUỸ CUỐI CA</b> · ${escapeHtml(input.reportedAt)}`,
    `🏦 Tồn quỹ theo sổ: <b>${escapeHtml(variables.ton_quy_so_sach)}</b>`,
    input.inBoxTotal > 0 ? `📦 Tiền trong hộp (chưa nộp quỹ): ${escapeHtml(variables.tien_trong_hop)}` : null,
    `🔐 Tiền trong két (đếm thực tế): <b>${escapeHtml(variables.tien_trong_ket)}</b>`,
    diffLine,
    input.actorName ? `🧑‍💼 Người báo: ${escapeHtml(input.actorName)}` : null,
    noteText ? `📝 ${escapeHtml(noteText)}` : null,
  ].filter(Boolean)
  return { text: lines.join('\n'), variables }
}

export function formatHousekeepingDigestMessage(input: {
  dayLabel: string
  date: string
  tasks: Array<{
    roomCode: string
    facilityName?: string | null
    taskTypeLabel: string
    assigneeName?: string | null
    statusLabel: string
    note?: string | null
  }>
  customTemplate?: string | null
}): { text: string } {
  const listLines: string[] = []
  const shown = input.tasks.slice(0, 25)
  for (const t of shown) {
    const place = t.facilityName ? `${t.facilityName} · P.${t.roomCode}` : `P.${t.roomCode}`
    const staff = t.assigneeName ? ` · 👤 ${t.assigneeName}` : ''
    listLines.push(
      `• <b>${escapeHtml(place)}</b> — ${escapeHtml(t.taskTypeLabel)} (${escapeHtml(t.statusLabel)})${escapeHtml(staff)}`,
    )
    if (t.note?.trim()) {
      listLines.push(`   <i>${escapeHtml(truncate(t.note, 90))}</i>`)
    }
  }
  if (input.tasks.length > shown.length) {
    listLines.push(`<i>… và +${input.tasks.length - shown.length} phòng khác</i>`)
  }
  const renderedList = listLines.length > 0 ? listLines.join('\n') : 'Không có phòng nào.'

  if (input.customTemplate?.trim()) {
    return {
      text: renderTelegramTemplate(
        input.customTemplate,
        {
          ngay_label: input.dayLabel.toUpperCase(),
          ngay: formatDateVN(input.date),
          so_phong: String(input.tasks.length),
          danh_sach_phong: renderedList,
        },
        { rawKeys: ['danh_sach_phong'] },
      ),
    }
  }

  const lines = [
    `🧹 <b>LỊCH DỌN PHÒNG ${escapeHtml(input.dayLabel.toUpperCase())} (${escapeHtml(formatDateVN(input.date))})</b>`,
    `Tổng cộng: <b>${input.tasks.length}</b> phòng`,
    '',
    renderedList,
  ]
  return { text: lines.join('\n') }
}

export function formatFinanceDailySummaryMessage(input: {
  date: string
  invoiceCollected: number
  invoicePaymentCount: number
  longTermExpense: number
  longTermExpenseCount: number
  shortTermIn: number
  shortTermOut: number
  overdueDebt: number
  customTemplate?: string | null
}): { text: string } {
  const vars = {
    ngay: formatDateVN(input.date),
    so_luot_thu: String(input.invoicePaymentCount),
    tong_thu_hoa_don: formatVND(input.invoiceCollected),
    so_phieu_chi: String(input.longTermExpenseCount),
    tong_chi_dai_han: formatVND(input.longTermExpense),
    thu_ngan_han: formatVND(input.shortTermIn),
    chi_ngan_han: formatVND(input.shortTermOut),
    cong_no_qua_han: formatVND(input.overdueDebt),
  }
  if (input.customTemplate?.trim()) {
    return { text: renderTelegramTemplate(input.customTemplate, vars) }
  }
  const lines = [
    `📊 <b>TỔNG KẾT TÀI CHÍNH NGÀY ${escapeHtml(vars.ngay)}</b>`,
    '',
    `💰 <b>Dài hạn:</b>`,
    `• Thu hoá đơn (${vars.so_luot_thu} lượt): <b>${escapeHtml(vars.tong_thu_hoa_don)}</b>`,
    `• Phiếu chi (${vars.so_phieu_chi} phiếu): <b>${escapeHtml(vars.tong_chi_dai_han)}</b>`,
    '',
    `💵 <b>Quỹ ngắn hạn:</b>`,
    `• Thu trong ngày: <b>${escapeHtml(vars.thu_ngan_han)}</b>`,
    `• Chi trong ngày: <b>${escapeHtml(vars.chi_ngan_han)}</b>`,
    '',
    `🔴 Công nợ hoá đơn quá hạn hiện tại: <b>${escapeHtml(vars.cong_no_qua_han)}</b>`,
  ]
  return { text: lines.join('\n') }
}

export function formatPayrollDisbursementAlertMessage(input: {
  month: string
  employeeCount: number
  totalPayable: number
  sections: Array<{
    label: string
    count: number
    payable: number
    members?: Array<{ fullName: string; payable: number }>
  }>
  note?: string | null
  actorName?: string | null
  botUsername?: string | null
}): { text: string; variables: Record<string, string>; replyMarkup?: unknown } {
  const [y, m] = input.month.split('-')
  const monthLabel = y && m ? `${m}/${y}` : input.month
  const sectionText = input.sections.slice(0, 12).map((s) => `• ${s.label} (${s.count}): ${formatVND(s.payable)}`)
  const hasMembers = input.sections.some((s) => s.members && s.members.length > 0)
  const memberLines: string[] = []
  if (hasMembers) {
    const totalMembers = input.sections.reduce((sum, s) => sum + (s.members?.length ?? 0), 0)
    const maxMembers = 60
    let shown = 0
    for (const s of input.sections) {
      const members = s.members ?? []
      if (members.length === 0) continue
      if (shown >= maxMembers) break
      memberLines.push(`• ${s.label} (${s.count} · ${formatVND(s.payable)}):`)
      for (const member of members) {
        if (shown >= maxMembers) break
        memberLines.push(`  - ${member.fullName}: ${formatVND(member.payable)}`)
        shown += 1
      }
    }
    if (totalMembers > maxMembers) {
      memberLines.push(`… và ${totalMembers - maxMembers} nhân sự khác`)
    }
  } else {
    memberLines.push(...sectionText)
  }

  const lines: Array<string | null> = [
    `💸 <b>BÁO CHI LƯƠNG THÁNG ${escapeHtml(monthLabel)}</b>`,
    `👥 Tổng nhân sự: <b>${input.employeeCount}</b> người`,
    `💰 Tổng thực chi: <b>${escapeHtml(formatVND(input.totalPayable))}</b>`,
  ]
  if (memberLines.length > 0) {
    lines.push('')
    lines.push(hasMembers ? '<b>📋 Danh sách chi tiết:</b>' : '<b>📋 Chi tiết theo bộ phận:</b>')
    for (const line of memberLines) {
      lines.push(escapeHtml(line))
    }
  }
  if (input.actorName) lines.push(`🧑‍💼 Người báo: ${escapeHtml(input.actorName)}`)
  if (input.note?.trim()) lines.push(`📝 ${escapeHtml(truncate(input.note, 200))}`)
  const url = buildTelegramDeepLink(input.botUsername?.trim() || null, 'home')
  return {
    text: lines.filter((l) => l !== null).join('\n'),
    variables: {
      thang: monthLabel,
      so_nhan_su: String(input.employeeCount),
      tong_chi: formatVND(input.totalPayable),
      chi_tiet_nhan_vien: memberLines.join('\n') || '—',
      chi_tiet_bo_phan: sectionText.join('\n') || '—',
      nguoi_bao: input.actorName || '—',
      ghi_chu: input.note?.trim() ? truncate(input.note, 200) : '',
    },
    replyMarkup: url ? { inline_keyboard: [[{ text: 'Mở Siris', url }]] } : undefined,
  }
}

export function formatSchedulePublishedMessage(input: {
  month: string
  employees: Array<{ fullName: string; shiftCount: number }>
  note?: string | null
  actorName?: string | null
  botUsername?: string | null
}): { text: string; variables: Record<string, string>; replyMarkup?: unknown } {
  const [y, m] = input.month.split('-')
  const monthLabel = y && m ? `${m}/${y}` : input.month
  const totalShifts = input.employees.reduce((sum, e) => sum + e.shiftCount, 0)
  const maxShown = 60
  const lines = input.employees.slice(0, maxShown).map((e) => `• ${e.fullName}: ${e.shiftCount} ca`)
  if (input.employees.length > maxShown) lines.push(`… và ${input.employees.length - maxShown} nhân sự khác`)
  const note = input.note?.trim() ? truncate(input.note, 200) : ''
  const url = buildTelegramDeepLink(input.botUsername?.trim() || null, 'home')
  const text = [
    `📅 <b>LỊCH LÀM VIỆC THÁNG ${escapeHtml(monthLabel)} ĐÃ XẾP XONG</b>`,
    `👥 Nhân sự có ca: <b>${input.employees.length}</b> người · <b>${totalShifts}</b> ca`,
    '',
    ...lines.map(escapeHtml),
    input.actorName ? `🧑‍💼 Người báo: ${escapeHtml(input.actorName)}` : null,
    note ? `📝 ${escapeHtml(note)}` : null,
  ]
    .filter((l) => l !== null)
    .join('\n')
  return {
    text,
    variables: {
      thang: monthLabel,
      so_nhan_su: String(input.employees.length),
      so_ca: String(totalShifts),
      danh_sach: lines.join('\n') || '—',
      nguoi_bao: input.actorName || '—',
      ghi_chu: note,
    },
    replyMarkup: url ? { inline_keyboard: [[{ text: 'Mở Siris', url }]] } : undefined,
  }
}

export function formatSalaryAdvancePaidMessage(input: {
  /** request: báo nhân sự biết để chi; paid: báo đã chi xong. */
  kind: 'request' | 'paid'
  month: string
  items: Array<{ date: string; fullName: string; amount: number; methodLabel: string }>
  note?: string | null
  actorName?: string | null
  botUsername?: string | null
}): { text: string; variables: Record<string, string>; replyMarkup?: unknown } {
  const [y, m] = input.month.split('-')
  const monthLabel = y && m ? `${m}/${y}` : input.month
  const total = input.items.reduce((sum, item) => sum + item.amount, 0)
  const maxItems = 60
  const detail = input.items
    .slice(0, maxItems)
    .map((item) => `• ${formatDateVN(item.date)} · ${item.fullName}: ${formatVND(item.amount)} (${item.methodLabel})`)
  if (input.items.length > maxItems) detail.push(`… và ${input.items.length - maxItems} khoản khác`)
  const title =
    input.kind === 'request' ? `ỨNG LƯƠNG THÁNG ${monthLabel} · CẦN CHI` : `ĐÃ CHI ỨNG LƯƠNG THÁNG ${monthLabel}`
  const totalLabel = input.kind === 'request' ? 'Tổng cần chi' : 'Tổng đã chi'
  const lines: string[] = [
    `💸 <b>${escapeHtml(title)}</b>`,
    `🧾 Số khoản: <b>${input.items.length}</b>`,
    `💰 ${totalLabel}: <b>${escapeHtml(formatVND(total))}</b>`,
    '',
    '<b>📋 Chi tiết:</b>',
    ...detail.map((line) => escapeHtml(line)),
  ]
  if (input.actorName) lines.push(`🧑‍💼 Người báo: ${escapeHtml(input.actorName)}`)
  if (input.note?.trim()) lines.push(`📝 ${escapeHtml(truncate(input.note, 200))}`)
  const url = buildTelegramDeepLink(input.botUsername?.trim() || null, 'home')
  return {
    text: lines.join('\n'),
    variables: {
      tieu_de: title,
      thang: monthLabel,
      nhan_tong: totalLabel,
      so_khoan: String(input.items.length),
      tong_chi: formatVND(total),
      chi_tiet: detail.join('\n') || '—',
      nguoi_bao: input.actorName || '—',
      ghi_chu: input.note?.trim() ? truncate(input.note, 200) : '',
    },
    replyMarkup: url ? { inline_keyboard: [[{ text: 'Mở Siris', url }]] } : undefined,
  }
}

export const LEAVE_KIND_LABELS = {
  paid_leave: 'Nghỉ có lương',
  unpaid_leave: 'Nghỉ không lương',
} as const

export function formatLeaveChangeMessage(input: {
  mode: 'created' | 'deleted'
  employeeName: string
  kind: keyof typeof LEAVE_KIND_LABELS
  /** Nghỉ không báo trước (chỉ có ở nghỉ không lương). */
  noNotice?: boolean
  day: string
  shiftLabel?: string | null
  note?: string | null
  actorName?: string | null
  botUsername?: string | null
}): {
  eventType: 'leave_created' | 'leave_deleted'
  text: string
  variables: Record<string, string>
  replyMarkup?: unknown
} {
  const created = input.mode === 'created'
  const kindLabel = `${LEAVE_KIND_LABELS[input.kind]}${input.noNotice ? ', không báo trước' : ''}`
  const lines: string[] = [
    created
      ? `🏖 <b>Đã thêm ngày nghỉ cho ${escapeHtml(input.employeeName)}</b>`
      : `↩️ <b>Đã xoá ngày nghỉ của ${escapeHtml(input.employeeName)}</b>`,
    `📅 ${created ? 'Ngày nghỉ' : 'Ngày đã xoá'}: <b>${escapeHtml(formatDateVN(input.day))}</b>`,
  ]
  if (input.shiftLabel) lines.push(`🗓 Ca: ${escapeHtml(input.shiftLabel)}`)
  lines.push(`📌 Loại nghỉ: ${escapeHtml(kindLabel)}`)
  if (created && input.note?.trim()) lines.push(`📝 Ghi chú: ${escapeHtml(truncate(input.note, 200))}`)
  if (input.actorName) lines.push(`✍️ ${created ? 'Người ghi' : 'Người xoá'}: ${escapeHtml(input.actorName)}`)
  if (!created) lines.push('Ngày này không còn tính là ngày nghỉ.')
  const url = buildTelegramDeepLink(input.botUsername?.trim() || null, 'home')
  return {
    eventType: created ? 'leave_created' : 'leave_deleted',
    text: lines.join('\n'),
    variables: {
      nhan_vien: input.employeeName,
      loai_nghi: kindLabel,
      ngay: formatDateVN(input.day),
      ca: input.shiftLabel || '—',
      nguoi_thuc_hien: input.actorName || '—',
      ghi_chu: input.note?.trim() ? truncate(input.note, 200) : '',
    },
    replyMarkup: url ? { inline_keyboard: [[{ text: 'Mở Siris', url }]] } : undefined,
  }
}

export function formatCustomScheduledMessage(input: {
  date: string
  scheduleTime?: string | null
  messageTemplate?: string | null
}): { text: string } | null {
  const tpl = input.messageTemplate?.trim()
  if (!tpl) return null
  const weekday = new Date(`${input.date}T12:00:00Z`).getUTCDay()
  const text = renderTelegramTemplate(tpl, {
    ngay: formatDateVN(input.date),
    thu: WEEKDAY_NAMES[weekday] ?? '',
    gio: input.scheduleTime?.trim() || '09:00',
  })
  return text ? { text } : null
}
