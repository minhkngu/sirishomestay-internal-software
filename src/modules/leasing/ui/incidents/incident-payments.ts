import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import type { IncidentPayment } from '../../server/incidents/service'

/** Mỗi khoản đã trả một dòng: ngày, số tiền, ai trả. Hiện kèm `whitespace-pre-line`. */
export const paymentsText = (payments: IncidentPayment[]) =>
  payments.map((p) => `${formatDateVN(p.occurredOn)} · ${formatVND(p.amount)} đ · ${p.paidBy}`).join('\n')
