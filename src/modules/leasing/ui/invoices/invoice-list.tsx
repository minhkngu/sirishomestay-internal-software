'use client'

import { CardLabels } from '@/components/table-cards'
import { toolbarSelect } from '@/components/list/toolbar-style'
import { useMemo, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { FileImageIcon as FileImage } from '@phosphor-icons/react/ssr'
import { useRouter } from 'next/navigation'
import { RoomPlate } from '@/components/room-plate'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { approveInvoiceAction, deleteInvoiceAction } from '../../actions'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { exportDocumentAction } from '@/modules/documents/actions'
import { InvoiceRowActions } from './invoice-row-actions'
import { MonthField } from '@/components/month-field'
import { FacilityFilter } from '@/components/list/facility-filter'
import { RoomFilter, roomIdLookup, type RoomFilterRoom } from '@/components/list/room-filter'
import { useTableFilter } from '@/components/list/table-filter'
import { Pager } from '@/components/list/pager'
import { ParamChips } from '@/components/list/param-chips'
import {
  matchesPlace,
  setListParams,
  useFacilitySelection,
  useListParam,
  usePager,
  useRoomSelection,
} from '@/components/list/use-list-params'
import { formatDateVN } from '@/domain/dates'
import { matchesInvoiceView, matchesPeriod, type InvoiceView } from '@/domain/list-filters'
import { formatVND } from '@/domain/money'
import { openAppFile } from '@/lib/open-file'
import { INVOICE_KIND_LABELS, INVOICE_STATUS_LABELS } from '../../domain/labels'
import type { listInvoices } from '../../server/invoices/queries'

type InvoiceRow = Awaited<ReturnType<typeof listInvoices>>[number]

const VIEWS = [
  ['all', 'Tất cả'],
  ['draft', INVOICE_STATUS_LABELS.draft],
  ['unpaid', INVOICE_STATUS_LABELS.unpaid],
  ['overdue', INVOICE_STATUS_LABELS.overdue],
] as const

export function InvoiceList({
  invoices,
  facilities,
  rooms,
  deleteFacilityIds,
  canEdit = true,
}: {
  invoices: InvoiceRow[]
  facilities: { id: string; name: string }[]
  rooms: RoomFilterRoom[]
  /** Cơ sở mà người dùng có quyền Xoá hoá đơn. */
  deleteFacilityIds: string[]
  canEdit?: boolean
}) {
  const rawView = useListParam('view') ?? 'all'
  const view = (VIEWS.some(([k]) => k === rawView) ? rawView : 'all') as InvoiceView
  const rawPeriod = useListParam('period') ?? ''
  const period = /^\d{4}-\d{2}$/.test(rawPeriod) ? rawPeriod : ''
  const rawKind = useListParam('loai') ?? ''
  const allowed = useMemo(() => facilities.map((f) => f.id), [facilities])
  const selected = useFacilitySelection(allowed)
  const roomIds = useMemo(() => rooms.map((r) => r.id), [rooms])
  const selectedRooms = useRoomSelection(roomIds)
  const roomOf = useMemo(() => roomIdLookup(rooms), [rooms])
  const [pdf, setPdf] = useState<{ url: string; code: string; id: string; kind: string } | null>(null)
  const [opening, startOpen] = useTransition()
  const openPdf = (i: InvoiceRow) =>
    startOpen(async () => {
      const r = await exportDocumentAction({
        docType: i.kind === 'termination' ? 'invoice_termination' : 'invoice_monthly',
        entityId: i.id,
        format: 'pdf',
      })
      if (!r.ok) toast.error(r.error)
      else setPdf({ url: `/api/files/${r.data.fileId}?inline=1`, code: i.code, id: i.id, kind: i.kind })
    })
  const downloadImage = () =>
    startOpen(async () => {
      if (!pdf) return
      const r = await exportDocumentAction({
        docType: pdf.kind === 'termination' ? 'invoice_termination' : 'invoice_monthly',
        entityId: pdf.id,
        format: 'png',
      })
      if (!r.ok) toast.error(r.error)
      else await openAppFile(r.data.fileId)
    })
  // Tổng dư nợ theo hợp đồng: các hoá đơn đã duyệt còn thiếu tiền (hoá đơn hoàn khách không tính)
  const debtByLease = useMemo(() => {
    const out: Record<string, number> = {}
    for (const i of invoices)
      if (i.status === 'approved' && i.total > 0 && i.total > i.paid)
        out[i.leaseId] = (out[i.leaseId] ?? 0) + (i.total - i.paid)
    return out
  }, [invoices])
  const names = useMemo(() => Object.fromEntries(facilities.map((f) => [f.id, f.name])), [facilities])

  const inScope = useMemo(
    () =>
      invoices.filter(
        (i) =>
          matchesPeriod(i.periodStart, period || null) && (selected.length === 0 || selected.includes(i.facilityId)),
      ),
    [invoices, period, selected],
  )
  // Menu loại: chỉ các loại đang có hoá đơn trong phạm vi Toà và Kỳ
  const kindOptions = useMemo(
    () =>
      (Object.keys(INVOICE_KIND_LABELS) as (keyof typeof INVOICE_KIND_LABELS)[])
        .filter((k) => inScope.some((i) => i.kind === k))
        .map((k) => ({ value: k, label: INVOICE_KIND_LABELS[k] })),
    [inScope],
  )
  const kind = kindOptions.some((o) => o.value === rawKind) ? rawKind : ''
  const scoped = useMemo(
    () =>
      inScope.filter(
        (i) =>
          matchesPlace([], selectedRooms, { facilityId: i.facilityId, roomId: roomOf(i.facilityId, i.roomCode) }) &&
          (!kind || i.kind === kind),
      ),
    [inScope, selectedRooms, roomOf, kind],
  )
  const {
    filtered: conditionRows,
    controls,
    filterKey,
  } = useTableFilter(scoped, [
    { id: 'code', label: 'Mã hóa đơn', value: (i) => i.code },
    { id: 'room', label: 'Phòng', value: (i) => i.roomCode },
    { id: 'facility', label: 'Tòa', value: (i) => names[i.facilityId] },
    {
      id: 'kind',
      label: 'Loại hóa đơn',
      value: (i) => INVOICE_KIND_LABELS[i.kind as keyof typeof INVOICE_KIND_LABELS],
    },
    { id: 'total', label: 'Tổng tiền', type: 'number', value: (i) => i.total },
    { id: 'paid', label: 'Đã thu', type: 'number', value: (i) => i.paid },
    { id: 'period', label: 'Kỳ', type: 'date', value: (i) => i.periodStart },
  ])
  const rows = conditionRows.filter((i) => matchesInvoiceView(i.state, view))
  const { pageRows, pager } = usePager(
    rows,
    'invoices',
    `${view}|${period}|${selected.join(',')}|${selectedRooms.join(',')}|${kind}|${filterKey}`,
  )

  // Chọn nhiều: thao tác nhanh áp cho các hoá đơn nháp trong phần đã chọn
  const router = useRouter()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [bulkBusy, startBulk] = useTransition()
  const deletable = useMemo(() => new Set(deleteFacilityIds), [deleteFacilityIds])
  const pickedDrafts = rows.filter((i) => picked.has(i.id) && i.state === 'draft')
  const pickedDeletable = pickedDrafts.filter((i) => deletable.has(i.facilityId))
  const pageIds = pageRows.map((i) => i.id)
  const allPageChecked = pageIds.length > 0 && pageIds.every((id) => picked.has(id))
  const toggle = (ids: string[], on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev)
      for (const id of ids) {
        if (on) next.add(id)
        else next.delete(id)
      }
      return next
    })
  const runBulk = (list: InvoiceRow[], fn: (id: string) => Promise<{ ok: boolean; error?: string }>, done: string) =>
    startBulk(async () => {
      let ok = 0
      const failed: string[] = []
      for (const i of list) {
        const r = await fn(i.id)
        if (r.ok) ok++
        else failed.push(`${i.code}: ${r.error ?? 'lỗi'}`)
      }
      if (ok) toast.success(`${done} ${ok} hoá đơn`)
      if (failed.length) toast.error(failed.slice(0, 3).join('\n'))
      setPicked(new Set())
      router.refresh()
    })

  const totalStats = useMemo(() => {
    const positive = conditionRows.filter((i) => i.total > 0)
    const totalBilled = positive.reduce((s, i) => s + i.total, 0)
    const totalPaid = positive.reduce((s, i) => s + Math.max(0, Math.min(i.paid, i.total)), 0)
    const totalReceivable = positive.reduce((s, i) => s + Math.max(0, i.total - i.paid), 0)
    const unpaidCount = positive.filter((i) => i.total > i.paid).length
    const overdueRows = conditionRows.filter((i) => i.state === 'overdue')
    const overdueTotal = overdueRows.reduce((s, i) => s + Math.max(0, i.total - i.paid), 0)
    const draftCount = conditionRows.filter((i) => i.state === 'draft').length
    const refundTotal = conditionRows.filter((i) => i.total < 0).reduce((s, i) => s + Math.abs(i.total), 0)
    const pct = totalBilled > 0 ? Math.round((totalPaid / totalBilled) * 100) : 0
    return {
      count: positive.length,
      totalBilled,
      totalPaid,
      totalReceivable,
      unpaidCount,
      overdueCount: overdueRows.length,
      overdueTotal,
      draftCount,
      refundTotal,
      pct,
    }
  }, [conditionRows])

  const rowActions = (i: InvoiceRow) => (
    <InvoiceRowActions
      canEdit={canEdit}
      id={i.id}
      code={i.code}
      draft={i.state === 'draft'}
      canDelete={deletable.has(i.facilityId)}
      unapproveBlock={i.paid > 0 ? 'Đã có khoản thu, xoá khoản thu ở tab Thu chi trước khi bỏ duyệt' : null}
      collect={
        i.status === 'approved' && i.total > i.paid && debtByLease[i.leaseId] > 0
          ? {
              leaseId: i.leaseId,
              roomCode: i.roomCode,
              tenantName: i.tenantName,
              debt: debtByLease[i.leaseId],
            }
          : i.status === 'approved' && i.total < 0 && i.paid > i.total
            ? {
                // Hoá đơn tổng âm: khoản chi hoàn khách
                leaseId: i.leaseId,
                roomCode: i.roomCode,
                tenantName: i.tenantName,
                debt: i.paid - i.total,
                refundInvoiceId: i.id,
              }
            : null
      }
    />
  )

  return (
    <>
      <div className="rounded-2xl border border-border/80 bg-card p-4 md:hidden">
        <p className="text-sm text-muted-foreground">Còn phải thu</p>
        <p className="text-2xl font-bold tabular-nums">{formatVND(totalStats.totalReceivable)} đ</p>
        <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary" style={{ width: `${totalStats.pct}%` }} />
        </div>
        <p className="mt-2 flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground tabular-nums">
          <span>
            Đã thu {totalStats.pct}% của {formatVND(totalStats.totalBilled)} đ
          </span>
          {totalStats.overdueCount > 0 && (
            <span className="font-semibold text-destructive">{totalStats.overdueCount} hoá đơn quá hạn</span>
          )}
        </p>
      </div>

      <div className="max-md:hidden">
        <div
          data-stats
          className="grid grid-cols-2 divide-y divide-border/70 rounded-2xl border border-border/80 bg-card lg:grid-cols-4 lg:divide-x lg:divide-y-0"
        >
          <div className="p-4">
            <div className="text-[13px] text-muted-foreground">Tổng phát sinh</div>
            <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatVND(totalStats.totalBilled)}
              <span className="ml-1 text-sm font-normal text-muted-foreground">đ</span>
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {totalStats.count} hoá đơn
              {totalStats.refundTotal > 0 ? ` · Hoàn ${formatVND(totalStats.refundTotal)} đ` : ''}
            </div>
          </div>
          <div className="p-4">
            <div className="text-[13px] text-muted-foreground">Đã thu</div>
            <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatVND(totalStats.totalPaid)}
              <span className="ml-1 text-sm font-normal text-muted-foreground">đ</span>
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">Tỷ lệ thu {totalStats.pct}%</div>
          </div>
          <div className="p-4">
            <div className="text-[13px] text-muted-foreground">Còn phải thu</div>
            <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatVND(totalStats.totalReceivable)}
              <span className="ml-1 text-sm font-normal text-muted-foreground">đ</span>
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">{totalStats.unpaidCount} hoá đơn chưa thu đủ</div>
          </div>
          <div className="p-4">
            <div className="text-[13px] text-muted-foreground">Quá hạn</div>
            <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-destructive">
              {formatVND(totalStats.overdueTotal)}
              <span className="ml-1 text-sm font-normal text-muted-foreground">đ</span>
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {totalStats.overdueCount} quá hạn · {totalStats.draftCount} nháp
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
        {/* Các chip trạng thái giữ một hàng; thiếu chỗ thì các menu lọc bên phải tự xuống dòng */}
        <div className="shrink-0">
          <ParamChips
            param="view"
            defaultValue="all"
            items={VIEWS.map(([value, label]) => ({
              value,
              label,
              count: conditionRows.filter((i) => matchesInvoiceView(i.state, value)).length,
            }))}
          />
        </div>
        <div data-filters className="flex min-w-0 flex-wrap items-center gap-2.5 xl:justify-end">
          <FacilityFilter rooms={rooms} facilities={facilities} align="left" />
          <RoomFilter rooms={rooms} facilities={facilities} align="left" />
          <Select
            value={kind || null}
            onValueChange={(v) => setListParams({ loai: v ? String(v) : null })}
            items={kindOptions}
          >
            <SelectTrigger aria-label="Loại hoá đơn" className={toolbarSelect}>
              <SelectValue placeholder="Tất cả loại" />
            </SelectTrigger>
            <SelectContent>
              {kind && <SelectItem value="">Tất cả loại</SelectItem>}
              {kindOptions.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <MonthField
            ariaLabel="Kỳ"
            value={period}
            onValueChange={(next) => setListParams({ period: next || null })}
            placeholder="Tất cả kỳ"
            className="w-36"
          />
          {controls}
        </div>
      </div>

      {picked.size > 0 && (
        <div className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-2xl flex-wrap items-center gap-2 rounded-2xl border border-border/80 bg-card/95 px-4 py-2.5 text-[13px] shadow-md backdrop-blur-sm">
          <span className="font-medium">Đã chọn {picked.size} hoá đơn</span>
          <span className="text-muted-foreground">({pickedDrafts.length} hoá đơn nháp)</span>
          <div className="ml-auto flex gap-2">
            {canEdit && (
              <Button
                size="sm"
                disabled={bulkBusy || pickedDrafts.length === 0}
                onClick={() => runBulk(pickedDrafts, (id) => approveInvoiceAction(id, {}), 'Đã duyệt')}
              >
                Duyệt nháp
              </Button>
            )}
            {deleteFacilityIds.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                disabled={bulkBusy || pickedDeletable.length === 0}
                onClick={() => setConfirmDelete(true)}
              >
                Xoá nháp
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={bulkBusy} onClick={() => setPicked(new Set())}>
              Bỏ chọn
            </Button>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Xoá ${pickedDeletable.length} hoá đơn nháp?`}
        description="Không thể hoàn tác."
        confirmLabel="Xoá"
        destructive
        onConfirm={() => runBulk(pickedDeletable, (id) => deleteInvoiceAction(id), 'Đã xoá')}
      />

      {/* Điện thoại, máy tính bảng: biển phòng, số tiền, và việc cần làm ở dòng cuối. */}
      <ul className="grid gap-2 md:grid-cols-2 lg:hidden">
        {pageRows.map((i) => {
          const debt = i.total > 0 ? i.total - i.paid : 0
          return (
            <li
              key={i.id}
              data-record-href={`/invoices/${i.id}`}
              className="rounded-2xl border border-border/80 bg-card p-3"
            >
              <div className="flex gap-3">
                <RoomPlate className="self-start" code={i.roomCode} place={names[i.facilityId]} tone="plain" />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-[15px] leading-5 font-semibold break-words">{i.tenantName}</p>
                  <p className="text-lg leading-6 font-bold tabular-nums">{formatVND(i.total)} đ</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {formatDateVN(i.periodStart)} – {formatDateVN(i.periodEnd)}
                  </p>
                  <button
                    type="button"
                    disabled={opening}
                    className="text-xs font-semibold text-primary underline-offset-2 hover:underline disabled:opacity-60"
                    onClick={() => openPdf(i)}
                  >
                    {i.code}
                  </button>
                </div>
                <Checkbox
                  aria-label={`Chọn ${i.code}`}
                  checked={picked.has(i.id)}
                  onCheckedChange={(v) => toggle([i.id], !!v)}
                />
              </div>
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                <p className="text-[13px] tabular-nums">
                  {i.state === 'draft' ? (
                    <span className="font-medium text-muted-foreground">{INVOICE_STATUS_LABELS.draft}</span>
                  ) : i.total <= 0 ? (
                    <span className="text-muted-foreground">Hoàn khách</span>
                  ) : debt > 0 ? (
                    <span className={i.state === 'overdue' ? 'font-semibold text-destructive' : 'font-medium'}>
                      {i.state === 'overdue' ? 'Quá hạn, còn nợ ' : 'Còn nợ '}
                      {formatVND(debt)} đ
                    </span>
                  ) : (
                    <span className="font-medium text-emerald-700">Đã thu đủ</span>
                  )}
                  {debt > 0 && i.dueDate && (
                    <span className="block text-xs text-muted-foreground">Hạn {formatDateVN(i.dueDate)}</span>
                  )}
                </p>
                <div className="ml-auto">{rowActions(i)}</div>
              </div>
            </li>
          )
        })}
        {rows.length === 0 && (
          <li className="rounded-2xl border border-border/80 bg-card p-8 text-center text-xs text-muted-foreground">
            Không có hoá đơn nào
          </li>
        )}
      </ul>

      {/* Invoices Table */}
      <div className="relative overflow-x-auto rounded-2xl border border-border/80 bg-card max-lg:hidden">
        <table data-cards className="w-full text-[13px]">
          <thead className="border-b border-border/70 text-left">
            <tr>
              <th className="w-px px-1.5 py-2.5 text-[13px] font-medium text-muted-foreground whitespace-nowrap">
                <Checkbox
                  aria-label="Chọn cả trang"
                  checked={allPageChecked}
                  onCheckedChange={(v) => toggle(pageIds, !!v)}
                />
              </th>
              <th className="w-px px-1.5 py-2.5 text-[13px] font-medium text-muted-foreground whitespace-nowrap">
                <span className="sr-only">Thao tác</span>
              </th>
              <th className="px-1.5 py-2.5 text-[13px] font-medium text-muted-foreground whitespace-nowrap">Mã</th>
              <th className="px-1.5 py-2.5 text-[13px] font-medium text-muted-foreground whitespace-nowrap">Phòng</th>
              {facilities.length > 1 && (
                <th className="px-1.5 py-2.5 text-[13px] font-medium text-muted-foreground whitespace-nowrap">Toà</th>
              )}
              <th className="px-1.5 py-2.5 text-[13px] font-medium text-muted-foreground whitespace-nowrap">
                Bên thuê
              </th>
              <th className="px-1.5 py-2.5 text-[13px] font-medium text-muted-foreground whitespace-nowrap">Kỳ</th>
              <th className="px-1.5 py-2.5 text-right text-[13px] font-medium text-muted-foreground whitespace-nowrap">
                Tiền thuê
              </th>
              <th className="px-1.5 py-2.5 text-right text-[13px] font-medium text-muted-foreground whitespace-nowrap">
                Dịch vụ
              </th>
              <th className="px-1.5 py-2.5 text-right text-[13px] font-medium text-muted-foreground whitespace-nowrap">
                Tổng
              </th>
              <th className="px-1.5 py-2.5 text-right text-[13px] font-medium text-muted-foreground whitespace-nowrap">
                Đã thu
              </th>
              <th className="px-1.5 py-2.5 text-right text-[13px] font-medium text-muted-foreground whitespace-nowrap">
                Còn nợ
              </th>
              <th className="px-1.5 py-2.5 text-[13px] font-medium text-muted-foreground whitespace-nowrap">Hạn</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {pageRows.map((i) => (
              <tr key={i.id} data-record-href={`/invoices/${i.id}`} className="transition-colors hover:bg-muted/30">
                <td data-m="check" className="px-1.5 py-2.5">
                  <Checkbox
                    aria-label={`Chọn ${i.code}`}
                    checked={picked.has(i.id)}
                    onCheckedChange={(v) => toggle([i.id], !!v)}
                  />
                </td>
                <td data-m="tools" className="px-1.5 py-2.5 whitespace-nowrap">
                  {rowActions(i)}
                </td>
                <td data-m="meta" className="px-1.5 py-2.5 whitespace-nowrap">
                  <button
                    type="button"
                    disabled={opening}
                    title="Xem bản PDF"
                    className="font-semibold text-primary hover:underline underline-offset-2 disabled:opacity-60"
                    onClick={() => openPdf(i)}
                  >
                    {i.code}
                  </button>
                </td>
                <td data-m="title" className="px-1.5 py-2.5 font-medium text-foreground">
                  <span className="block max-w-24 truncate">
                    <span className="lg:hidden">Phòng </span>
                    {i.roomCode}
                  </span>
                </td>
                {facilities.length > 1 && (
                  <td data-m="meta" className="px-1.5 py-2.5 text-muted-foreground">
                    <span className="block max-w-24 truncate">{names[i.facilityId]}</span>
                  </td>
                )}
                <td data-m="line" className="px-1.5 py-2.5 font-medium text-foreground">
                  <span className="block max-w-28 truncate">{i.tenantName}</span>
                </td>
                <td data-m="meta" className="px-1.5 py-2.5 text-muted-foreground whitespace-nowrap">
                  {formatDateVN(i.periodStart)} – {formatDateVN(i.periodEnd)}
                </td>
                <td
                  data-m="hide"
                  className="px-1.5 py-2.5 text-right text-muted-foreground tabular-nums whitespace-nowrap"
                >
                  {formatVND(i.rentTotal)} đ
                </td>
                <td
                  data-m="hide"
                  className="px-1.5 py-2.5 text-right text-muted-foreground tabular-nums whitespace-nowrap"
                >
                  {formatVND(i.serviceTotal)} đ
                </td>
                <td
                  data-m="value"
                  className="px-1.5 py-2.5 text-right font-semibold text-foreground tabular-nums whitespace-nowrap"
                >
                  {formatVND(i.total)} đ
                </td>
                <td
                  data-m="hide"
                  className="px-1.5 py-2.5 text-right text-muted-foreground tabular-nums whitespace-nowrap"
                >
                  {formatVND(i.paid)} đ
                </td>
                <td data-m="foot" className="px-1.5 py-2.5 text-right font-medium tabular-nums whitespace-nowrap">
                  {i.total > 0 ? (
                    <span className={i.total > i.paid ? 'text-destructive' : 'text-muted-foreground'}>
                      {i.total > i.paid ? (
                        <>
                          <span className="lg:hidden">Còn nợ </span>
                          {formatVND(i.total - i.paid)} đ
                        </>
                      ) : (
                        <>
                          <span className="lg:hidden">Đã thu đủ</span>
                          <span className="max-lg:hidden">{formatVND(0)} đ</span>
                        </>
                      )}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td data-m="foot" className="px-1.5 py-2.5 text-muted-foreground whitespace-nowrap">
                  {i.dueDate && <span className="lg:hidden">Hạn </span>}
                  <span>{i.dueDate ? formatDateVN(i.dueDate) : '—'}</span>
                  {i.state === 'overdue' && (
                    <span className="ml-1.5 inline-flex items-center whitespace-nowrap rounded-full border border-transparent bg-destructive/10 h-5.5 px-2 text-xs leading-none font-medium text-destructive">
                      Quá hạn
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={facilities.length > 1 ? 13 : 12} className="p-8 text-center text-xs text-muted-foreground">
                  Không có hoá đơn nào
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <CardLabels />
      </div>
      <Pager {...pager} />
      <Dialog
        open={!!pdf}
        onOpenChange={(open) => {
          if (!open) setPdf(null)
        }}
      >
        <DialogContent className="w-[min(95vw,960px)] max-w-none sm:max-w-none rounded-2xl">
          <DialogTitle>Hoá đơn {pdf?.code}</DialogTitle>
          {pdf && (
            <iframe
              title={`Hoá đơn ${pdf.code} PDF`}
              src={pdf.url}
              className="h-[70vh] w-full rounded-xl border border-border/80"
            />
          )}
          <div className="flex justify-end">
            <Button type="button" variant="outline" disabled={opening} onClick={downloadImage}>
              <FileImage className="size-4 text-muted-foreground" aria-hidden="true" />
              Tải ảnh
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
