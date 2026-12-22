'use client'
import { CardLabels } from '@/components/table-cards'
import { useState, useTransition, useEffect } from 'react'
import { PaperPlaneTiltIcon as Send } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useTableFilter } from '@/components/list/table-filter'
import { EmptyState } from '@/components/list/empty-state'
import { YearMonthAccordion } from '@/components/list/year-month-accordion'
import { PageHeader } from '@/components/list/page-header'
import { SummaryStrip } from '@/components/list/summary-strip'
import { DeleteButton } from '@/components/delete-button'
import { RowActions, RowEditButton, RowMoreMenu, RowPrimaryButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { PAYMENT_METHOD_DISPLAY_LABELS } from '@/domain/payment-labels'
import type { EmployeeOption } from '@/modules/hr'
import { AttachmentPhotos, PhotoPicker, uploadOne } from '@/modules/platform/ui'
import { StatusChip, type StatusTone } from '@/components/status-chip'
import { advanceStatusLabel } from '../domain/advance-status'
import {
  cancelSalaryAdvanceRequestAction,
  deleteSalaryAdvanceAction,
  notifySalaryAdvancePaidAction,
  setSalaryAdvanceStatusAction,
} from '../actions'
import { AdvanceRequestDialog } from './advance-request-dialog'
import { AdjustmentDialog } from './adjustment-dialog'

type AdvanceRow = {
  id: string
  employeeId: string
  paidOn: string
  amount: number
  method: string
  /** requested (chờ duyệt), pending (chờ chi), paid (đã chi), rejected hoặc cancelled. */
  status: string
  receipts: { id: string; name: string }[]
  /** Yêu cầu do nhân viên gửi: lý do ứng và lý do bị từ chối. */
  reason?: string
  rejectReason?: string
}

/** Khoản ứng thật (nhân sự ghi hoặc đã duyệt); yêu cầu chưa duyệt, bị từ chối, đã rút chỉ người duyệt xử lý được. */
const isReal = (status: string) => status === 'pending' || status === 'paid'
const STATUS_TONE: Record<string, StatusTone> = {
  paid: 'ok',
  pending: 'warn',
  requested: 'warn',
  rejected: 'danger',
  cancelled: 'muted',
}

export function AdvanceList({
  month,
  year,
  collapsed,
  rows,
  employees,
  canEdit,
  basePath = '/hr/advances',
  focusId,
  canRequest = false,
}: {
  month: string
  /** Năm đang lọc khi thu gọn hết các tháng. */
  year?: number
  /** Đang thu gọn hết: chỉ hiện bộ lọc năm và các dòng tháng. */
  collapsed?: boolean
  rows: AdvanceRow[]
  employees: EmployeeOption[]
  canEdit: boolean
  /** Đường dẫn trang để chuyển tháng; trang cá nhân của nhân viên dùng đường dẫn riêng. */
  basePath?: string
  /** Khoản được mở từ trang Duyệt: cuộn tới và làm nổi dòng. */
  focusId?: string
  /** Trang cá nhân: nhân viên được gửi yêu cầu ứng và rút yêu cầu còn chờ duyệt. */
  canRequest?: boolean
}) {
  const [adding, setAdding] = useState(false)
  useEffect(() => {
    if (focusId) document.getElementById(`advance-${focusId}`)?.scrollIntoView({ block: 'center' })
  }, [focusId])
  const [editingId, setEditingId] = useState<string | null>(null)
  // null: báo cả danh sách đang xem; có id: chỉ báo một khoản.
  const [notifyOpen, setNotifyOpen] = useState(false)
  const [notifyRowId, setNotifyRowId] = useState<string | null>(null)
  const [notifyNote, setNotifyNote] = useState('')
  // Khi bấm Đã chi: có báo vào nhóm Telegram hay chỉ đổi trạng thái.
  const [alsoNotify, setAlsoNotify] = useState(true)
  // Ảnh biên nhận chọn trong hộp thoại Đã chi, tải lên khi xác nhận để đi kèm tin Telegram.
  const [receiptFiles, setReceiptFiles] = useState<File[]>([])
  const [changing, startChange] = useTransition()
  const [notifying, startNotify] = useTransition()
  // Lấy theo id để ảnh vừa thêm, xoá hiện ngay trong form sửa.
  const editing = rows.find((row) => row.id === editingId)
  const name = (id: string) => employees.find((employee) => employee.id === id)?.fullName ?? ''
  const { filtered, controls, active } = useTableFilter(rows, [
    { id: 'employee', label: 'Nhân viên', value: (row) => name(row.employeeId) },
    { id: 'date', label: 'Ngày ứng', type: 'date', value: (row) => row.paidOn },
    { id: 'amount', label: 'Số tiền', type: 'number', value: (row) => row.amount },
    { id: 'method', label: 'Hình thức chi', value: (row) => PAYMENT_METHOD_DISPLAY_LABELS[row.method] },
    { id: 'status', label: 'Trạng thái', value: (row) => advanceStatusLabel(row.status) },
  ])
  // Chỉ có một nhân viên (trang "của tôi"): không cần lọc theo người.
  const single = employees.length <= 1
  const total = filtered.reduce((sum, r) => sum + r.amount, 0)
  const pendingRows = filtered.filter((row) => row.status === 'pending')
  // Bấm Báo ứng lương: chỉ các khoản còn chờ chi. Bấm Đã chi ở dòng: riêng khoản đó.
  const notifyRows = notifyRowId ? filtered.filter((row) => row.id === notifyRowId) : pendingRows
  const notifyTotal = notifyRows.reduce((sum, r) => sum + r.amount, 0)
  const savedReceipts = notifyRowId ? (notifyRows[0]?.receipts.length ?? 0) : 0
  const openNotify = (rowId: string | null) => {
    setNotifyRowId(rowId)
    setAlsoNotify(true)
    setReceiptFiles([])
    setNotifyOpen(true)
  }
  return (
    <div className="space-y-4">
      <PageHeader
        title="Ứng lương"
        action={
          canRequest ? (
            <AdvanceRequestDialog />
          ) : canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={pendingRows.length === 0}
                onClick={() => openNotify(null)}
              >
                <Send className="mr-1.5 size-4" />
                Báo ứng lương
              </Button>
              <Button data-add disabled={employees.length === 0} onClick={() => setAdding(true)}>
                Ghi ứng lương
              </Button>
            </div>
          ) : undefined
        }
      />
      <YearMonthAccordion basePath={basePath} month={collapsed ? null : month} year={year}>
        <SummaryStrip
          items={[
            { label: 'Ứng trong tháng', value: formatVND(total), unit: '₫' },
            ...(single
              ? []
              : [
                  { label: 'Nhân viên', value: String(new Set(filtered.map((r) => r.employeeId)).size), unit: 'người' },
                ]),
            { label: 'Số khoản', value: String(filtered.length), unit: 'khoản' },
            { label: 'Chờ chi', value: String(pendingRows.length), unit: 'khoản' },
          ]}
        />
        {!single && (
          <div data-filters className="flex flex-wrap items-center gap-2">
            {controls}
          </div>
        )}
        {filtered.length === 0 ? (
          <EmptyState title={active ? 'Không có kết quả phù hợp bộ lọc' : 'Chưa có khoản ứng nào trong tháng'} />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
            <Table data-cards>
              <TableHeader>
                <TableRow>
                  {(canEdit || canRequest) && (
                    <TableHead>
                      <span className="sr-only">Thao tác</span>
                    </TableHead>
                  )}
                  <TableHead>Ngày ứng</TableHead>
                  <TableHead>Nhân viên</TableHead>
                  <TableHead className="text-right">Số tiền</TableHead>
                  <TableHead>Hình thức chi</TableHead>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead>Biên nhận</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="tabular-nums">
                {filtered.map((row) => (
                  <TableRow
                    key={row.id}
                    id={`advance-${row.id}`}
                    className={row.id === focusId ? 'bg-primary/5 ring-2 ring-primary/40 ring-inset' : undefined}
                  >
                    {canRequest && (
                      <TableCell>
                        {row.status === 'requested' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={changing}
                            onClick={() =>
                              startChange(async () => {
                                const res = await cancelSalaryAdvanceRequestAction(row.id)
                                if (!res.ok) return void toast.error(res.error)
                                toast.success('Đã rút yêu cầu')
                              })
                            }
                          >
                            Rút
                          </Button>
                        )}
                      </TableCell>
                    )}
                    {canEdit && (
                      <TableCell>
                        {isReal(row.status) && (
                          <RowActions className="justify-start" share={false}>
                            {/* Cùng một khung cho mọi dòng (chỗ nút Đã chi, ⋯, Sửa, Xoá) để biểu tượng không lệch cột. */}
                            {row.status === 'pending' ? (
                              <RowPrimaryButton onClick={() => openNotify(row.id)}>Đã chi</RowPrimaryButton>
                            ) : (
                              <span aria-hidden className="hidden w-15 shrink-0 md:block" />
                            )}
                            <RowMoreMenu
                              items={
                                row.status === 'pending'
                                  ? []
                                  : [
                                      {
                                        key: 'pending',
                                        label: 'Chuyển về chờ chi',
                                        onSelect: () =>
                                          startChange(async () => {
                                            const res = await setSalaryAdvanceStatusAction({
                                              id: row.id,
                                              status: 'pending',
                                            })
                                            if (!res.ok) toast.error(res.error)
                                          }),
                                        disabled: changing,
                                      },
                                    ]
                              }
                            />
                            <RowEditButton label="Sửa khoản ứng" onClick={() => setEditingId(row.id)} />
                            <DeleteButton
                              label="Xoá khoản ứng"
                              title="Xoá khoản ứng này?"
                              description={`${name(row.employeeId)}, ngày ${formatDateVN(row.paidOn)}, ${formatVND(row.amount)} ₫. Ảnh biên nhận cũng bị xoá.`}
                              action={() => deleteSalaryAdvanceAction(row.id)}
                            />
                          </RowActions>
                        )}
                      </TableCell>
                    )}
                    <TableCell>{formatDateVN(row.paidOn)}</TableCell>
                    <TableCell className="font-medium">{name(row.employeeId)}</TableCell>
                    <TableCell className="text-right font-semibold">{formatVND(row.amount)}</TableCell>
                    <TableCell>{PAYMENT_METHOD_DISPLAY_LABELS[row.method]}</TableCell>
                    <TableCell>
                      <StatusChip tone={STATUS_TONE[row.status] ?? 'warn'}>{advanceStatusLabel(row.status)}</StatusChip>
                      {row.reason && row.status === 'requested' && (
                        <span className="block text-xs text-muted-foreground">{row.reason}</span>
                      )}
                      {row.rejectReason && row.status === 'rejected' && (
                        <span className="block text-xs text-destructive">Lý do: {row.rejectReason}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {row.receipts.length > 0 ? <AttachmentPhotos photos={row.receipts} readOnly compact /> : '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <CardLabels />
          </div>
        )}
      </YearMonthAccordion>
      <FormDialog
        open={notifyOpen}
        onOpenChange={setNotifyOpen}
        title={notifyRowId ? 'Xác nhận đã chi khoản ứng' : 'Báo ứng lương cho nhân sự'}
        description={
          notifyRowId
            ? 'Đánh dấu khoản ứng này đã chi, có thể báo luôn vào nhóm Telegram.'
            : 'Báo vào nhóm Telegram để nhân sự biết các khoản ứng đang chờ chi.'
        }
      >
        <div className="space-y-4">
          <div className="space-y-1 rounded-xl border border-border/70 bg-muted/30 p-3 text-sm">
            <p>
              Số khoản: <strong>{notifyRows.length}</strong>
            </p>
            <p>
              {notifyRowId ? 'Tổng đã chi' : 'Tổng cần chi'}:{' '}
              <strong className="tabular-nums">{formatVND(notifyTotal)} ₫</strong>
            </p>
          </div>
          {notifyRowId && (
            <Label className="flex items-center gap-2 font-normal">
              <Checkbox checked={alsoNotify} onCheckedChange={(checked) => setAlsoNotify(checked === true)} />
              Báo vào nhóm Telegram
            </Label>
          )}
          {notifyRowId && (
            <>
              {savedReceipts > 0 && (
                <p className="text-sm text-muted-foreground">Khoản này đã có {savedReceipts} ảnh biên nhận.</p>
              )}
              <PhotoPicker
                id="advance-paid-receipt"
                label="Ảnh biên nhận"
                files={receiptFiles}
                onChange={setReceiptFiles}
                disabled={notifying}
                hint={
                  alsoNotify
                    ? 'Ảnh biên nhận (cũ và mới) được gửi kèm tin vào nhóm Telegram.'
                    : 'Ảnh được lưu vào khoản ứng; không gửi Telegram vì đang tắt báo vào nhóm.'
                }
              />
            </>
          )}
          {(!notifyRowId || alsoNotify) && (
            <div className="space-y-1.5">
              <Label htmlFor="advance-notify-note">Ghi chú (tuỳ chọn)</Label>
              <Textarea
                id="advance-notify-note"
                rows={2}
                placeholder={notifyRowId ? 'Ví dụ: Đã chuyển khoản' : 'Ví dụ: Chi trước ngày 10'}
                value={notifyNote}
                onChange={(e) => setNotifyNote(e.target.value)}
              />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setNotifyOpen(false)}>
              Huỷ
            </Button>
            <Button
              type="button"
              disabled={notifying || notifyRows.length === 0}
              onClick={() =>
                startNotify(async () => {
                  if (notifyRowId) {
                    // Ảnh lên trước để tin Telegram gửi ngay sau đó đã có ảnh biên nhận.
                    try {
                      for (const file of receiptFiles) await uploadOne(file, 'advance_receipt', notifyRowId)
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : 'Không tải được ảnh biên nhận')
                      return
                    }
                    setReceiptFiles([])
                    const changed = await setSalaryAdvanceStatusAction({ id: notifyRowId, status: 'paid' })
                    if (!changed.ok) {
                      toast.error(changed.error)
                      return
                    }
                    if (!alsoNotify) {
                      toast.success('Đã đánh dấu đã chi')
                      setNotifyOpen(false)
                      return
                    }
                  }
                  const res = await notifySalaryAdvancePaidAction({
                    kind: notifyRowId ? 'paid' : 'request',
                    month,
                    items: notifyRows.map((row) => ({
                      id: row.id,
                      date: row.paidOn,
                      fullName: name(row.employeeId) || '—',
                      amount: row.amount,
                      methodLabel: PAYMENT_METHOD_DISPLAY_LABELS[row.method] ?? row.method,
                    })),
                    note: notifyNote.trim() || undefined,
                  })
                  if (!res.ok) {
                    // Khoản đã chuyển sang đã chi; chỉ tin nhắn chưa gửi được.
                    if (notifyRowId) {
                      toast.warning(`Đã đánh dấu đã chi, nhưng chưa báo được vào nhóm: ${res.error}`)
                      setNotifyOpen(false)
                    } else toast.error(res.error)
                    return
                  }
                  toast.success(
                    notifyRowId
                      ? `Đã đánh dấu đã chi và báo ${res.data.sent} nhóm Telegram`
                      : `Đã gửi tới ${res.data.sent} nhóm Telegram`,
                  )
                  setNotifyOpen(false)
                  setNotifyNote('')
                })
              }
            >
              {notifyRowId ? 'Xác nhận đã chi' : 'Gửi vào nhóm Telegram'}
            </Button>
          </div>
        </div>
      </FormDialog>
      {editing && (
        <AdjustmentDialog
          month={month}
          kind="advance"
          editing={{
            id: editing.id,
            employeeId: editing.employeeId,
            day: editing.paidOn,
            amount: editing.amount,
            note: '',
            method: editing.method,
          }}
          receipts={editing.receipts}
          employees={employees}
          rules={[]}
          onClose={() => setEditingId(null)}
        />
      )}
      {adding && (
        <AdjustmentDialog
          month={month}
          kind="advance"
          employees={employees}
          rules={[]}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  )
}
