import { z } from 'zod'
import { MAX_MONEY } from '@/domain/money'
import { LINE_TYPES, REFUND_KINDS } from '../../domain/payment-request'

const money = z
  .number({ error: 'Nhập số tiền' })
  .int('Số tiền phải là số đồng nguyên')
  .positive('Số tiền phải lớn hơn 0')
  .max(MAX_MONEY, 'Số tiền quá lớn')
const text = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự`).default('')
const note = text(1000)
const optionalId = z.uuid().nullable().default(null)

const payee = z.object({
  name: text(200),
  phone: text(30),
  bankName: text(100),
  bankAccount: text(40),
  bankAccountName: text(200),
})

const line = z.object({
  type: z.enum(LINE_TYPES),
  /** Mã khoản do form tạo sẵn để tải ảnh theo khoản ngay sau khi lưu phiếu. */
  lineId: z.uuid().optional(),
  /** Ghi chú riêng của khoản. */
  note: text(500),
  sourceId: optionalId,
  /** Chỉ khoản nhập tay mới dùng cơ sở và nội dung gửi lên; khoản có gốc lấy từ gốc. */
  facilityId: optionalId,
  title: text(200),
  amount: money.optional(),
  purchaseKind: z.enum(['deposit', 'payment'], { error: 'Chọn đặt cọc hay thanh toán' }).default('payment'),
  /** Chỉ khoản hoàn tiền khách. */
  refundKind: z.enum(REFUND_KINDS, { error: 'Chọn lý do hoàn tiền' }).nullable().default(null),
  payee: payee.prefault({}),
  /** Lý do khi số tiền khác giá cũ. */
  reason: text(500),
  /** Vị trí trong phiếu đang sửa, để biết giá cũ của khoản nhập tay. */
  savedIndex: z.number().int().min(0).optional(),
})
export type LineInput = z.output<typeof line>

export const requestInput = z.object({
  lines: z.array(line).min(1, 'Chọn ít nhất một khoản').max(50, 'Tối đa 50 khoản một đợt'),
  /** Có giá trị là phiếu chỉ có tổng (chỉ khoản sửa chữa, khác): các khoản không mang số tiền. */
  lumpSum: money.optional(),
  /** Cộng thêm (dương) hoặc giảm (âm) trên tổng các khoản. */
  surcharge: z
    .number()
    .int('Số tiền phải là số đồng nguyên')
    .min(-MAX_MONEY, 'Số tiền quá lớn')
    .max(MAX_MONEY, 'Số tiền quá lớn')
    .optional(),
  /** Nội dung của phần cộng, giảm. */
  surchargeNote: text(200),
  /** Phiếu nội bộ: cần quyền Tài chính nội bộ để đặt hoặc đổi. */
  internal: z.boolean().optional(),
  note,
})

export const versionInput = z.object({ id: z.uuid(), revision: z.number().int() })
export const returnInput = versionInput.extend({
  reason: z.string().trim().min(1, 'Nhập lý do từ chối').max(500, 'Tối đa 500 ký tự'),
})
export const adjustInput = versionInput.extend({
  /** Vị trí khoản cần chỉnh; không có là chỉnh tổng của phiếu chỉ có tổng. */
  index: z.number().int().min(0).optional(),
  amount: money,
  reason: z.string().trim().min(1, 'Nhập lý do điều chỉnh').max(500, 'Tối đa 500 ký tự'),
})
export const payInput = versionInput.extend({
  paidOn: z.iso.date('Chọn ngày chi'),
  /** Hình thức thực chi của cả phiếu. */
  method: z.enum(['transfer', 'cash']).optional(),
  /** Chi hỗn hợp: hình thức của từng dòng, theo thứ tự dòng trên phiếu. */
  lineMethods: z
    .array(z.enum(['transfer', 'cash']))
    .max(50)
    .optional(),
  expenseMethod: z.enum(['transfer', 'cash']).optional(),
  sourceMethod: z.enum(['external', 'cash']).optional(),
  note: text(500),
})
