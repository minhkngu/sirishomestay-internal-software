'use client'
import { DeleteButton } from '@/components/delete-button'
import { RowActions, RowEditButton } from '@/components/row-actions'
import { CaretDownIcon as ChevronDown } from '@phosphor-icons/react/ssr'
import { buttonVariants } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { formatVND } from '@/domain/money'
import { deleteAdjustmentAction } from '../actions'
import type { EditableAdjustment } from '../domain/adjustment-edit'
import type { EmployeePayroll } from '../domain/payroll'
import type { AdjustmentKind } from './adjustment-dialog'
import { payrollLineLabel } from './payroll-line-label'
import { payrollLineDetails } from './payroll-line-details'

/** Số tiền có dấu: số trừ dùng "−". */
export const signedMoney = (value: number) => `${value < 0 ? '−' : ''}${formatVND(Math.abs(value))}`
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
                {payrollLineLabel(line)}
                <span className="block text-xs text-muted-foreground">
                  {[
                    line.kind === 'allowance' ? 'điều chỉnh' : line.kind === 'bonus' ? 'thưởng' : null,
                    ...payrollLineDetails(line),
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
      {onRecord && (
        <DropdownMenu>
          <DropdownMenuTrigger className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5')}>
            Ghi khoản
            <ChevronDown className="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-max min-w-44">
            <DropdownMenuItem onClick={() => onRecord('advance')}>Ghi ứng lương</DropdownMenuItem>
            <DropdownMenuItem disabled={!canRecordViolation} onClick={() => onRecord('violation')}>
              Ghi vi phạm
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onRecord('bonus')}>Ghi thưởng</DropdownMenuItem>
            <DropdownMenuItem onClick={() => onRecord('allowance')}>Điều chỉnh</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {onRecord && !canRecordViolation && (
        <p className="text-xs text-muted-foreground">Chưa có quy chuẩn vi phạm đang sử dụng.</p>
      )}
    </div>
  )
}
