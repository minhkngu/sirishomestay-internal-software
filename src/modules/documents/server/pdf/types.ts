import type { BankAccount } from '@/domain/types'
import type { TenantKind } from '@/domain/tenant-kind'
export type InvoicePdfData = {
  kind: 'monthly' | 'termination'
  code: string
  issueDate: string
  periodStart: string
  periodEnd: string
  dueDate: string | null
  facility: { name: string; address: string }
  room: string
  tenant: {
    name: string
    phone: string | null
    kind?: TenantKind
    idDocument?: string | null
    taxCode?: string | null
    email?: string | null
  }
  lines: {
    description: string
    quantity: number
    unitLabel: string
    unitPrice: number
    amount: number
    group?: 'discount' | 'tax'
    coefficient?: number
  }[]
  total: number
  /** Phần còn thiếu của các hoá đơn kỳ trước cùng hợp đồng. */
  oldDebt?: number
  paid: number
  bank: BankAccount | null
  /** Ghi chú nhân viên viết cho khách, in trên hoá đơn. */
  note?: string
}
export type ReceiptPdfData = {
  code: string
  invoiceCode: string
  paidOn: string
  amount: number
  method: string
  receivedBy: string
  facility: { name: string; address: string }
  room: string
  tenant: { name: string; phone: string | null }
}
