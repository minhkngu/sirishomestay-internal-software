'use client'

import { formatDateVN, todayVN } from '@/domain/dates'
import type { DueRule } from '@/domain/types'
import { computeDueDate } from '../../domain/due-date'

/** Ví dụ hạn thanh toán của quy tắc đang chọn, để người cấu hình thấy kết quả trước khi lưu. */
export function DueRulePreview({ rule }: { rule: DueRule }) {
  const today = todayVN()
  const month = today.slice(0, 7)
  const day = rule.kind === 'days_after_approval' ? rule.days : rule.day
  if (!Number.isInteger(day) || day < (rule.kind === 'days_after_approval' ? 0 : 1)) return null
  return (
    <p className="rounded-lg bg-muted/60 px-3 py-2 text-[13px] text-muted-foreground">
      Xem trước: hoá đơn kỳ {month.slice(5)}/{month.slice(0, 4)}, duyệt ngày {formatDateVN(today)}, hạn thanh toán là{' '}
      <span className="font-semibold text-foreground">{formatDateVN(computeDueDate(rule, today, month))}</span>. Áp dụng
      cho hoá đơn lập hoặc duyệt sau khi lưu; hoá đơn đã có hạn và hợp đồng có quy tắc riêng giữ nguyên.
    </p>
  )
}
