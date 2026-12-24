'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { RoomPlate } from '@/components/room-plate'
import { RowActions, RowDeleteButton, RowEditButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useTableFilter } from '@/components/list/table-filter'
import { Pager } from '@/components/list/pager'
import { usePager } from '@/components/list/use-list-params'
import { formatDateVN } from '@/domain/dates'
import { deleteMeterReadingAction, deleteMeterReadingsAction, updateMeterReadingAction } from '../server/meters/actions'
import type { ReadingHistoryRow } from '../server/meters/history'

const fmt = (value: number) => value.toLocaleString('vi-VN')
const monthLabel = (period: string) => `${Number(period.slice(5))}/${period.slice(0, 4)}`

/** Các đồng hồ đã chốt trong tháng đang lọc: mỗi dòng một lần chốt (đồng hồ, phòng · toà, số đầu, số cuối, ngày chốt). Chỉ số tháng đã dùng trong hoá đơn đã duyệt thì khoá; chỉ số bàn giao chỉ để tham khảo nên không khoá. */
export function ReadingHistory({
  rows: allRows,
  facilityName,
  paged,
  total,
  canDelete,
  canEdit = true,
}: {
  rows: ReadingHistoryRow[]
  facilityName: string
  /** Có phân trang (đã chọn năm hoặc Tất cả); không thì chỉ hiện các lần chốt mới nhất. */ paged: boolean
  total: number
  /** Có quyền Xoá Chỉ số ở cơ sở này không (ẩn nút xoá và ô chọn khi false). */
  canDelete: boolean
  canEdit?: boolean
}) {
  const router = useRouter()
  const { filtered, controls, active, filterKey } = useTableFilter(allRows, [
    { id: 'meter', label: 'Đồng hồ', value: (row) => row.meterName },
    { id: 'room', label: 'Phòng', value: (row) => row.roomCode },
    { id: 'date', label: 'Ngày chốt', type: 'date', value: (row) => row.readOn },
    { id: 'opening', label: 'Số đầu', type: 'number', value: (row) => row.opening },
    { id: 'closing', label: 'Số cuối', type: 'number', value: (row) => row.closing },
    { id: 'usage', label: 'Tiêu thụ', type: 'number', value: (row) => row.usage },
  ])
  const { pageRows, pager } = usePager(
    filtered,
    'meter-history',
    `${allRows.length}|${allRows[0]?.id ?? ''}|${filterKey}`,
  )
  const rows = paged ? pageRows : filtered.slice(0, 15)
  const displayTotal = active ? filtered.length : total
  // Không dùng Map.groupBy: điện thoại iOS cũ chưa có.
  const grouped = new Map<string, ReadingHistoryRow[]>()
  for (const row of rows) grouped.set(row.roomId, [...(grouped.get(row.roomId) ?? []), row])
  const byRoom = [...grouped.values()]
  const [pending, start] = useTransition()
  const [editing, setEditing] = useState<ReadingHistoryRow | null>(null)
  const [value, setValue] = useState('')
  const [openValue, setOpenValue] = useState('')
  const [readOn, setReadOn] = useState('')
  const [deleting, setDeleting] = useState<ReadingHistoryRow | null>(null)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const selectable = canDelete ? rows : []
  const chosen = selectable.filter((r) => selected.has(r.id))
  const allChosen = selectable.length > 0 && chosen.length === selectable.length
  const toggle = (id: string) =>
    setSelected((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const toggleAll = () => setSelected(allChosen ? new Set() : new Set(selectable.map((r) => r.id)))
  const removeMany = () => {
    const ids = chosen.map((r) => r.id)
    start(async () => {
      const r = await deleteMeterReadingsAction(ids)
      setBulkDeleting(false)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      setSelected(new Set())
      toast.success(
        `Đã xoá ${r.data.deleted} lần chốt${r.data.skipped ? `, bỏ qua ${r.data.skipped} dòng không xoá được` : ''}`,
      )
      router.refresh()
    })
  }

  const openEdit = (row: ReadingHistoryRow) => {
    setEditing(row)
    setValue(String(row.closing))
    setOpenValue(String(row.opening))
    setReadOn(row.readOn)
    setError('')
  }
  const liveEditError = (() => {
    if (!editing) return ''
    if (value.trim() !== '' && !/^\d+$/.test(value.trim())) return 'Nhập số cuối kỳ là số nguyên không âm'
    const handover = editing.kind !== 'monthly'
    if (!handover && openValue.trim() !== '' && !/^\d+$/.test(openValue.trim())) {
      return 'Nhập số đầu kỳ là số nguyên không âm'
    }
    if (!handover && value.trim() !== '' && openValue.trim() !== '' && Number(value) < Number(openValue)) {
      return 'Số cuối kỳ không được nhỏ hơn số đầu kỳ'
    }
    return ''
  })()

  const save = () => {
    if (!editing || liveEditError) return
    if (!/^\d+$/.test(value.trim())) {
      setError('Nhập số cuối kỳ là số nguyên không âm')
      return
    }
    const handover = editing.kind !== 'monthly'
    if (!handover && !/^\d+$/.test(openValue.trim())) {
      setError('Nhập số đầu kỳ là số nguyên không âm')
      return
    }
    start(async () => {
      // Số đầu là của riêng lần ghi này, lưu cùng số cuối; không đổi lần ghi nào khác
      const r = await updateMeterReadingAction(editing.id, {
        value: Number(value),
        readOn,
        ...(editing.kind === 'monthly' && Number(openValue) !== editing.opening ? { opening: Number(openValue) } : {}),
      })
      if (!r.ok) {
        setError(r.error)
        return
      }
      toast.success('Đã sửa chỉ số')
      setEditing(null)
      router.refresh()
    })
  }
  const remove = () => {
    if (!deleting) return
    const row = deleting
    start(async () => {
      const r = await deleteMeterReadingAction(row.id)
      setDeleting(null)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      toast.success('Đã xoá chỉ số')
      router.refresh()
    })
  }

  const meterCell = (r: ReadingHistoryRow) => (
    <>
      <div className="text-foreground">
        {r.meterName}
        {r.kind === 'handover' && (
          <span className="ml-1.5 inline-flex items-center whitespace-nowrap rounded-full border border-transparent bg-muted h-5.5 px-2 text-xs leading-none font-normal text-muted-foreground">
            chỉ số bàn giao
          </span>
        )}
        {r.kind === 'termination' && (
          <span className="ml-1.5 inline-flex items-center whitespace-nowrap rounded-full border border-transparent bg-muted h-5.5 px-2 text-xs leading-none font-normal text-muted-foreground">
            chốt thanh lý
          </span>
        )}
      </div>
      {r.meterCode && <div className="text-xs text-muted-foreground">{r.meterCode}</div>}
    </>
  )
  const actions = (r: ReadingHistoryRow) => (
    <RowActions>
      {canEdit && (
        <RowEditButton
          label={`Sửa chỉ số ${r.meterName} phòng ${r.roomCode}`}
          disabled={pending}
          onClick={() => openEdit(r)}
        />
      )}
      {canDelete && (
        <RowDeleteButton
          label={`Xoá chỉ số ${r.meterName} phòng ${r.roomCode}`}
          disabled={pending}
          onClick={() => setDeleting(r)}
        />
      )}
    </RowActions>
  )

  if (rows.length === 0) {
    return (
      <div className="space-y-3">
        {controls}
        <div className="rounded-2xl border border-dashed border-border/80 bg-card/60 p-8 text-center text-xs text-muted-foreground">
          Chưa có lần chốt nào theo bộ lọc này.
        </div>
      </div>
    )
  }
  return (
    <div className="space-y-3">
      {controls}
      <div className="rounded-2xl border border-border/80 bg-card">
        <div className="border-b border-border/70 px-4 py-3 text-xs text-muted-foreground">
          {paged
            ? `${displayTotal} lần chốt`
            : displayTotal > rows.length
              ? `${rows.length} lần chốt mới nhất (còn ${displayTotal - rows.length} lần nữa, chọn Năm hoặc Tất cả để xem)`
              : `${rows.length} lần chốt`}{' '}
          · số đầu là lần chốt liền trước của đồng hồ
        </div>
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th className="w-10 px-4 py-2.5">
                  {canDelete && (
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả"
                      checked={allChosen}
                      ref={(el) => {
                        if (el) el.indeterminate = chosen.length > 0 && !allChosen
                      }}
                      onChange={toggleAll}
                      disabled={selectable.length === 0}
                    />
                  )}
                </th>
                <th className="px-4 py-2.5 text-left font-normal">Đồng hồ</th>
                <th className="px-4 py-2.5 text-left font-normal">Phòng</th>
                <th className="px-4 py-2.5 text-left font-normal">Toà</th>
                <th className="px-4 py-2.5 text-right font-normal">Số đầu</th>
                <th className="px-4 py-2.5 text-right font-normal">Số cuối</th>
                <th className="px-4 py-2.5 text-left font-normal">Ngày chốt</th>
                <th className="w-40 px-4 py-2.5" aria-label="Thao tác" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-border/60">
                  <td className="px-4 py-2.5">
                    {canDelete && (
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${r.meterName} phòng ${r.roomCode} tháng ${monthLabel(r.period)}`}

                        checked={selected.has(r.id)}
                        onChange={() => toggle(r.id)}
                      />
                    )}
                  </td>
                  <td className="px-4 py-2.5">{meterCell(r)}</td>
                  <td className="px-4 py-2.5 text-foreground">Phòng {r.roomCode}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{facilityName}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">{fmt(r.opening)}</td>
                  <td className="px-4 py-2.5 text-right font-medium tabular-nums text-foreground">{fmt(r.closing)}</td>
                  <td className="px-4 py-2.5 tabular-nums">{formatDateVN(r.readOn)}</td>
                  <td className="px-4 py-2.5">{actions(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* Điện thoại, máy tính bảng: gom theo phòng, mỗi đồng hồ một dòng dưới biển phòng. */}
        <ul className="divide-y divide-border/60 lg:hidden">
          {byRoom.map((group) => (
            <li key={group[0].roomId} className="flex gap-3 p-3">
              <RoomPlate className="self-start" code={group[0].roomCode} tone="plain" />
              <ul className="min-w-0 flex-1 divide-y divide-border/50">
                {group.map((r) => (
                  <li key={r.id} className="flex items-start gap-2 py-2 first:pt-0 last:pb-0">
                    {canDelete && (
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${r.meterName} phòng ${r.roomCode} tháng ${monthLabel(r.period)}`}
                        className="mt-1"
                        checked={selected.has(r.id)}
                        onChange={() => toggle(r.id)}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0 truncate text-sm font-semibold">{r.meterName}</span>
                        <span className="text-base font-bold whitespace-nowrap tabular-nums">+{fmt(r.usage)}</span>
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {fmt(r.opening)} → {fmt(r.closing)}, chốt {formatDateVN(r.readOn)}
                      </p>
                    </div>
                    {actions(r)}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>

        {paged && (
          <div className="px-4 pb-3">
            <Pager {...pager} />
          </div>
        )}

        {chosen.length > 0 && (
          <div className="fixed inset-x-0 bottom-4 z-30 mx-auto flex w-fit max-w-[calc(100vw-2rem)] items-center gap-3 rounded-2xl border border-border/80 bg-card/95 px-4 py-2.5 shadow-md backdrop-blur-sm">
            <span className="text-sm tabular-nums text-foreground">Đã chọn {chosen.length}</span>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Bỏ chọn
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              className="border-rose-200/80 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
              onClick={() => setBulkDeleting(true)}
            >
              Xoá đã chọn
            </Button>
          </div>
        )}
        <ConfirmDialog
          open={bulkDeleting}
          onOpenChange={setBulkDeleting}
          title={`Xoá ${chosen.length} lần chốt chỉ số?`}
          description="Các lần chốt đã chọn sẽ bị xoá, Không thể hoàn tác."
          confirmLabel="Xoá"
          destructive
          onConfirm={removeMany}
        />
        {editing && (
          <FormDialog
            open
            onOpenChange={(o) => {
              if (!o) setEditing(null)
            }}
            title={`Sửa chỉ số ${editing.meterName} phòng ${editing.roomCode}`}
            description={`Tháng ${monthLabel(editing.period)} · số đầu tự điền bằng số cuối tháng trước, sửa riêng ở đây không ảnh hưởng lần ghi khác`}
            size="sm"
          >
            <div className="space-y-3">
              {editing.kind === 'monthly' && (
                <div className="space-y-1.5">
                  <Label htmlFor="history-open">Số đầu kỳ</Label>
                  <Input
                    id="history-open"
                    inputMode="numeric"
                    value={openValue}
                    onChange={(e) => setOpenValue(e.target.value)}
                    className="text-right tabular-nums"
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="history-value">{editing.kind !== 'monthly' ? 'Chỉ số ban đầu' : 'Số cuối kỳ'}</Label>
                <Input
                  id="history-value"
                  inputMode="numeric"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  className="text-right tabular-nums"
                />
              </div>
              <DateField id="history-read-on" label="Ngày chốt" value={readOn} onValueChange={setReadOn} />
              {(liveEditError || error) && (
                <p role="alert" className="text-sm text-destructive">
                  {liveEditError || error}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
                  Huỷ
                </Button>
                <Button type="button" disabled={pending || !!liveEditError} onClick={save}>
                  {pending ? 'Đang lưu…' : 'Lưu'}
                </Button>
              </div>
            </div>
          </FormDialog>
        )}
        <ConfirmDialog
          open={!!deleting}
          onOpenChange={(o) => {
            if (!o) setDeleting(null)
          }}
          title="Xoá lần chốt chỉ số này?"
          description={
            deleting
              ? `Chỉ số ${deleting.meterName} phòng ${deleting.roomCode} tháng ${monthLabel(deleting.period)} sẽ bị xoá. Không thể hoàn tác.`
              : ''
          }
          confirmLabel="Xoá"
          destructive
          onConfirm={remove}
        />
      </div>
    </div>
  )
}
