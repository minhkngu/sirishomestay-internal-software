'use client'
import { useState } from 'react'
import { ImageIcon as ImageDown } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import type { EmployeePayroll } from '../domain/payroll'
import { downloadPayrollImage } from './export-payroll-image'
import type { PayslipMode } from './payslip-model'
import { PayslipTable } from './payslip-table'

const MODES: { value: PayslipMode; label: string }[] = [
  { value: 'full', label: 'Đầy đủ (kèm giờ công)' },
  { value: 'summary', label: 'Tổng hợp (gửi nhân viên)' },
]

/** Xem phiếu lương dạng bảng, chọn bản đầy đủ hoặc tổng hợp; ảnh PNG chỉ dựng khi bấm xuất. */
export function PayslipPreview({ employee, month }: { employee: EmployeePayroll; month: string }) {
  const [mode, setMode] = useState<PayslipMode>('full')
  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Kiểu phiếu lương" className="inline-flex rounded-lg border border-border p-0.5">
        {MODES.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={mode === item.value}
            onClick={() => setMode(item.value)}
            className={`rounded-md px-3 py-1.5 text-sm ${mode === item.value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <PayslipTable employee={employee} mode={mode} />
      <Button
        onClick={() => {
          try {
            downloadPayrollImage(
              employee,
              month,
              `phieu-luong-${mode === 'summary' ? 'tong-hop-' : ''}${month}-${employee.employeeId}.png`,
              mode,
            )
          } catch {
            toast.error('Không thể xuất ảnh phiếu lương')
          }
        }}
      >
        <ImageDown className="size-4" />
        Xuất ảnh PNG
      </Button>
    </div>
  )
}
