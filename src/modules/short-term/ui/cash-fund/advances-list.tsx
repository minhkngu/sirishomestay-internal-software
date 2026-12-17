'use client'

import { useState } from 'react'
import { CaretRightIcon as ChevronRight } from '@phosphor-icons/react/ssr'
import { RowMoreMenu, RowPrimaryButton } from '@/components/row-actions'
import { Badge } from '@/components/ui/badge'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { REIMBURSEMENT_METHOD_LABELS } from '../../domain/constants'
import { staffRef } from '../../domain/staff-ref'
import type { CashTransactionItem } from '../../server/cash-fund/service'

/** Khoản ứng gom theo người: mỗi người một dòng, bấm vào để xem từng khoản. */
export function AdvancesList({
  advances,
  pending,
  onReimburse,
  onUndo,
}: {
  advances: CashTransactionItem[]
  pending: boolean
  onReimburse: (advances: CashTransactionItem[]) => void
  onUndo: (id: string) => void
}) {
  const [openKeys, setOpenKeys] = useState<string[]>([])
  const groups = new Map<string, CashTransactionItem[]>()
  for (const a of advances) {
    const key = staffRef(a.advancedByUserId, a.advancedByEmployeeId)
    groups.set(key, [...(groups.get(key) ?? []), a])
  }

  return (
    <ul
      aria-label="Khoản ứng theo nhân viên"
      className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70 bg-card text-sm"
    >
      {[...groups].map(([key, items]) => {
        const open = openKeys.includes(key)
        const name = items[0].advancedByName ?? 'Nhân viên'
        // Khoản đã vào thực chi lương được hoàn cùng lương, không hoàn ở quỹ.
        const payable = items.filter((a) => !a.reimbursedAt && !a.payrollDisbursementId)
        const total = items.reduce((sum, a) => sum + a.amount, 0)
        return (
          <li key={key}>
            <div className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenKeys((keys) => (open ? keys.filter((k) => k !== key) : [...keys, key]))}
                className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left focus-visible:outline-2 focus-visible:outline-primary"
              >
                <ChevronRight
                  className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-90' : ''}`}
                />
                <span className="truncate font-medium">{name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{items.length} khoản</span>
                <span className="ml-auto font-semibold whitespace-nowrap tabular-nums">{formatVND(total)}đ</span>
              </button>
              <div className="flex w-32 justify-end">
                {payable.length > 0 && (
                  <RowPrimaryButton onClick={() => onReimburse(payable)} disabled={pending}>
                    {payable.length > 1 ? 'Hoàn tất cả' : 'Hoàn tiền'}
                  </RowPrimaryButton>
                )}
              </div>
            </div>
            {open && (
              <ul className="divide-y divide-border/40 border-t border-border/60 bg-muted/20">
                {items.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-3 py-2.5 pr-4 pl-10">
                    <div className="min-w-0 flex-1">
                      <div>
                        <span className="tabular-nums">{formatDateVN(a.occurredOn)}</span>
                        <span className="ml-2 font-medium">{a.categoryName ?? 'Chi tiền'}</span>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {[
                          a.facilityCode ? `${a.facilityCode}${a.roomCode ? ` · P.${a.roomCode}` : ''}` : null,
                          a.guestName,
                          a.note,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                      {a.reimbursedAt && (
                        <div className="text-xs text-emerald-700">
                          Đã hoàn {a.reimbursedOn ? formatDateVN(a.reimbursedOn) : ''}
                          {a.reimbursementMethod ? ` · ${REIMBURSEMENT_METHOD_LABELS[a.reimbursementMethod]}` : ''}
                          {a.reimbursementNote ? ` · ${a.reimbursementNote}` : ''}
                        </div>
                      )}
                    </div>
                    <span className="font-medium whitespace-nowrap tabular-nums">{formatVND(a.amount)}đ</span>
                    <div className="flex w-32 justify-end">
                      {a.payrollDisbursementId ? (
                        !a.reimbursedAt && <Badge variant="secondary">Chờ chi lương</Badge>
                      ) : a.reimbursedAt ? (
                        <RowMoreMenu
                          items={[{ key: 'undo', label: 'Huỷ hoàn', disabled: pending, onSelect: () => onUndo(a.id) }]}
                        />
                      ) : (
                        items.length > 1 && (
                          <RowPrimaryButton onClick={() => onReimburse([a])} disabled={pending}>
                            Hoàn tiền
                          </RowPrimaryButton>
                        )
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </li>
        )
      })}
    </ul>
  )
}
