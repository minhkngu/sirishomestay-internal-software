'use client'
import { CardLabels } from '@/components/table-cards'
import { useTableFilter } from '@/components/list/table-filter'
import { DeleteButton } from '@/components/delete-button'
import { RowActions, RowEditButton } from '@/components/row-actions'
import { formatDateVN, todayVN } from '@/domain/dates'
import { estimateSocialInsurance } from '@/domain/hr-insurance'
import { formatVND } from '@/domain/money'
import { deleteTermsAction } from '../actions'
import { shiftRateList, type ShiftRate } from '../domain/shift-rates'
import type { EmploymentTerms } from '../index'

function RateCell({ rates, defaultRate }: { rates: ShiftRate[]; defaultRate: string | null }) {
  if (rates.length === 0) return defaultRate ? `${formatVND(Number(defaultRate))} ₫` : '—'
  return rates.map((rate) => (
    <span key={rate.name} className="block whitespace-nowrap">
      <span className="mr-2 text-xs font-normal text-muted-foreground">{rate.name}</span>
      {formatVND(Number(rate.hourlyRate))} ₫
    </span>
  ))
}

/** Lịch sử thay đổi lương theo giờ (CSKH): mỗi dòng một ngày áp dụng, mới nhất ở trên. */
export function SalaryHistory({
  terms,
  onEdit,
  onDeleted,
  shiftTemplates = [],
}: {
  terms: EmploymentTerms[]
  shiftTemplates?: { id: string; name: string }[]
  /** Không truyền thì bảng chỉ để xem. */
  onEdit?: (term: EmploymentTerms) => void
  onDeleted?: (term: EmploymentTerms) => void
}) {
  const rows = [...terms].sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))
  const { filtered, controls } = useTableFilter(rows, [
    { id: 'date', label: 'Ngày áp dụng', type: 'date', value: (row) => row.effectiveDate },
    { id: 'rate', label: 'Đơn giá giờ', type: 'number', value: (row) => row.hourlyRate },
    { id: 'allowance', label: 'Phụ cấp', type: 'number', value: (row) => row.fixedAllowance },
    {
      id: 'insurance',
      label: 'BHXH',
      type: 'number',
      value: (row) =>
        row.insuranceSalary != null
          ? estimateSocialInsurance(row.insuranceSalary, row.socialInsuranceRate)
          : row.socialInsurance,
    },
  ])
  if (terms.length === 0) return <p className="text-sm text-muted-foreground">Chưa có mức lương nào.</p>
  const today = todayVN()
  const currentId = rows.find((term) => term.effectiveDate <= today)?.id
  return (
    <div className="space-y-3">
      {controls}
      <div className="overflow-x-auto rounded-md border">
        <table data-cards className="w-full text-left text-sm">
          <thead>
            <tr className="border-b text-[13px] text-muted-foreground [&>th]:p-2 [&>th]:font-medium">
              <th>Ngày áp dụng</th>
              <th>Trạng thái</th>
              <th className="text-right">Đơn giá giờ</th>
              <th className="text-right">Phụ cấp</th>
              <th className="text-right">BHXH</th>
              {onEdit && <th aria-label="Thao tác" />}
            </tr>
          </thead>
          <tbody>
            {filtered.map((term) => (
              <tr key={term.id} className="border-b last:border-0 [&>td]:p-2">
                <td data-m="title">{formatDateVN(term.effectiveDate)}</td>
                <td data-m="aside">
                  {term.id === currentId ? (
                    <span className="text-xs text-primary">Đang áp dụng</span>
                  ) : term.effectiveDate > today ? (
                    <span className="text-xs text-muted-foreground">Sắp áp dụng</span>
                  ) : (
                    <span className="text-xs text-muted-foreground">Đã qua</span>
                  )}
                </td>
                <td data-m="line" className="text-right font-semibold tabular-nums">
                  <RateCell
                    rates={shiftRateList(term.shiftHourlyRates, shiftTemplates, term.hourlyRate)}
                    defaultRate={term.hourlyRate}
                  />
                </td>
                <td data-m="meta" className="text-right tabular-nums">
                  {term.fixedAllowance ? <span className="lg:hidden">Phụ cấp </span> : null}
                  {term.fixedAllowance ? `${formatVND(Number(term.fixedAllowance))} ₫` : '—'}
                  {term.fixedAllowances?.map((item, index) => (
                    <span key={`${item.name}-${index}`} className="block text-xs text-muted-foreground">
                      {item.name}: {formatVND(Number(item.amount))} ₫
                    </span>
                  ))}
                </td>
                <td data-m="meta" className="text-right tabular-nums">
                  {term.insuranceSalary != null || term.socialInsurance ? (
                    <span className="lg:hidden">BHXH </span>
                  ) : null}
                  {term.insuranceSalary != null
                    ? `${formatVND(estimateSocialInsurance(term.insuranceSalary, term.socialInsuranceRate))} ₫`
                    : term.socialInsurance
                      ? `${formatVND(Number(term.socialInsurance))} ₫`
                      : '—'}
                </td>
                {onEdit && (
                  <td data-m="tools" className="w-px">
                    <RowActions>
                      <RowEditButton label="Sửa mức lương" onClick={() => onEdit(term)} />
                      <DeleteButton
                        label="Xoá mức lương"
                        title="Xoá mức lương này?"
                        description={`Mức áp dụng từ ${formatDateVN(term.effectiveDate)}.`}
                        action={() => deleteTermsAction(term.id)}
                        onDeleted={onDeleted && (() => onDeleted(term))}
                      />
                    </RowActions>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <CardLabels />
      </div>
    </div>
  )
}
