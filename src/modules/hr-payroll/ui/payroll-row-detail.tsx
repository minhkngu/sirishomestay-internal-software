'use client'
import { DeleteButton } from '@/components/delete-button'
import { RowActions, RowEditButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { formatVND } from '@/domain/money'
import { deleteAdjustmentAction } from '../actions'
import type { EditableAdjustment } from '../domain/adjustment-edit'
import type { EmployeePayroll } from '../domain/payroll'
import type { AdjustmentKind } from './adjustment-dialog'

/** Số tiền có dấu: số trừ dùng "−". */
export const signedMoney = (value: number) => `${value < 0 ? '−' : ''}${formatVND(Math.abs(value))}`
const hours = (minutes: number) => `${(minutes / 60).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} giờ`
export function PayrollRowDetail({
  employee,
  violations,
  canRecordViolation,
  adjustments,
  onEdit,
  onRecord,
}: {
  employee: EmployeePayroll
  violations: { id: string; ruleAmountSnapshot?: string | null }[]
  /** Không truyền: người xem không được ghi khoản. */
  canRecordViolation: boolean
  onRecord?: (kind: AdjustmentKind) => void
  /** Khoản thưởng và điều chỉnh còn sửa, xoá được (rỗng khi kỳ đã chốt hoặc chỉ được xem). Khoản khác sửa ở trang gốc. */
  adjustments: EditableAdjustment[]
  onEdit: (row: EditableAdjustment) => void
}) {
  return (
    <div className="space-y-3 text-sm">
      {employee.lines.length === 0 && <p className="text-muted-foreground">Không có khoản nào trong kỳ.</p>}
      <ul className="divide-y divide-border/60">
        {employee.lines.map((line, i) => {
          const rule =
            line.kind === 'violation' ? violations.find((item) => item.id === line.sourceId)?.ruleAmountSnapshot : null
          const source =
            line.kind === 'allowance' || line.kind === 'bonus'
              ? adjustments.find((item) => item.id === line.sourceId)
              : undefined
          return (
            <li key={i} className="flex items-start justify-between gap-3 py-1.5">
              <span>
                {line.description}
                <span className="block text-xs text-muted-foreground">
                  {[
                    line.kind === 'allowance' ? 'điều chỉnh' : line.kind === 'bonus' ? 'thưởng' : null,
                    line.minutes != null ? hours(line.minutes) : null,
                    rule ? `mức quy chuẩn đã ghi ${formatVND(Number(rule))} ₫` : null,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="tabular-nums">{signedMoney(line.amount)}</span>
                {source && (
                  <RowActions>
                    <RowEditButton label={`Sửa ${line.description}`} onClick={() => onEdit(source)} />
                    <DeleteButton
                      label={`Xoá ${line.description}`}
                      title="Xoá khoản này?"
                      description={`${line.description}: ${signedMoney(line.amount)} ₫`}
                      action={() => deleteAdjustmentAction(source.id)}
                    />
                  </RowActions>
                )}
              </span>
            </li>
          )
        })}
      </ul>
      <p className="flex justify-between gap-3 border-t border-border pt-2 font-semibold">
        <span>Còn trả</span>
        <span className="tabular-nums">{signedMoney(employee.payable)} ₫</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {onRecord && (
          <>
            <Button variant="outline" size="sm" onClick={() => onRecord('advance')}>
              Ghi ứng lương
            </Button>
            <Button variant="outline" size="sm" disabled={!canRecordViolation} onClick={() => onRecord('violation')}>
              Ghi vi phạm
            </Button>
            <Button variant="outline" size="sm" onClick={() => onRecord('bonus')}>
              Ghi thưởng
            </Button>
            <Button variant="outline" size="sm" onClick={() => onRecord('allowance')}>
              Điều chỉnh
            </Button>
          </>
        )}
      </div>
      {onRecord && !canRecordViolation && (
        <p className="text-xs text-muted-foreground">Chưa có quy chuẩn vi phạm đang sử dụng.</p>
      )}
    </div>
  )
}
