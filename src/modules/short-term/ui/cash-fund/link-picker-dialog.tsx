'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatVND } from '@/domain/money'

export type LinkPickerOption = {
  id: string
  label: string
  hint?: string
  facilityId?: string | null
  roomId?: string | null
  /** Người thực hiện (sự cố). */
  assigneeIds?: string[]
  /** Nhãn trạng thái đã dịch, ví dụ "Đang xử lý". */
  status?: string
  /** Liên hệ (thợ, nhà cung cấp…) đã gắn vào sự cố; có mảng này thì popup hiện và lọc theo liên hệ. */
  contacts?: Named[]
}
type Named = { id: string; name: string }

const ALL = '__all__'

function FilterSelect({
  label,
  value,
  onChange,
  items,
  disabled,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  items: { value: string; label: string }[]
  disabled?: boolean
}) {
  return (
    <Select value={value} onValueChange={(v) => v && onChange(v)} items={items} disabled={disabled}>
      <SelectTrigger aria-label={label} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((it) => (
          <SelectItem key={it.value} value={it.value}>
            {it.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
/** Một lần chi đã gắn vào sự cố hoặc món hàng. */
export type LinkPickerHistoryItem = { occurredOn: string; amount: number; note: string }

/**
 * Chọn sự cố hoặc món hàng cho khoản chi trong popup, kèm lịch sử các lần chi đã gắn
 * (một sự cố, một món có thể được chi nhiều lần).
 */
export function LinkPickerField({
  id,
  title,
  placeholder,
  options,
  history,
  value,
  onChange,
  noneLabel,
  emptyText,
  facilities = [],
  rooms = [],
  people = [],
}: {
  id: string
  title: string
  placeholder: string
  options: LinkPickerOption[]
  history: Record<string, LinkPickerHistoryItem[]>
  value: string
  onChange: (id: string) => void
  /** Có thì cho phép bỏ chọn (không gắn). */
  noneLabel?: string
  emptyText: string
  /** Có danh sách nào thì popup hiện chi tiết và bộ lọc theo đó. */
  facilities?: Named[]
  rooms?: (Named & { facilityId: string })[]
  people?: Named[]
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [fFacility, setFFacility] = useState(ALL)
  const [fRoom, setFRoom] = useState(ALL)
  const [fPerson, setFPerson] = useState(ALL)
  const [fContact, setFContact] = useState(ALL)
  const selected = options.find((o) => o.id === value)
  const q = query.trim().toLowerCase()
  const facilityName = new Map(facilities.map((f) => [f.id, f.name]))
  const roomName = new Map(rooms.map((r) => [r.id, r.name]))
  const personName = new Map(people.map((p) => [p.id, p.name]))
  const showPerson = people.length > 0
  const showContact = options.some((o) => o.contacts !== undefined)
  const contactChoices = [...new Map(options.flatMap((o) => o.contacts ?? []).map((c) => [c.id, c])).values()].sort(
    (a, b) => a.name.localeCompare(b.name, 'vi'),
  )
  const shown = options.filter(
    (o) =>
      (!q || o.label.toLowerCase().includes(q)) &&
      (fFacility === ALL || o.facilityId === fFacility) &&
      (fRoom === ALL || o.roomId === fRoom) &&
      (fPerson === ALL || (fPerson === '__none__' ? !o.assigneeIds?.length : !!o.assigneeIds?.includes(fPerson))) &&
      (fContact === ALL ||
        (fContact === '__none__' ? !o.contacts?.length : !!o.contacts?.some((c) => c.id === fContact))),
  )
  const roomChoices = rooms.filter((r) => r.facilityId === fFacility)
  /** Có danh sách toà thì phải chọn toà rồi mới chọn được phòng. */
  const needFacility = facilities.length > 0 && fFacility === ALL
  const personChoices = people.filter((p) => options.some((o) => o.assigneeIds?.includes(p.id)))
  const detail = (o: LinkPickerOption) =>
    [
      o.facilityId ? facilityName.get(o.facilityId) : null,
      o.roomId ? roomName.get(o.roomId) : null,
      showPerson
        ? `Người thực hiện: ${o.assigneeIds?.map((id) => personName.get(id) ?? 'Không rõ').join(', ') || 'Chưa giao'}`
        : null,
      showContact ? `Liên hệ: ${o.contacts?.length ? o.contacts.map((c) => c.name).join(', ') : 'chưa gắn'}` : null,
      o.status,
    ]
      .filter(Boolean)
      .join(' · ')

  return (
    <>
      <Button
        id={id}
        type="button"
        variant="outline"
        className="h-9 w-full justify-between font-normal"
        onClick={() => setOpen(true)}
      >
        <span className={selected ? 'truncate' : 'truncate text-muted-foreground'}>
          {selected ? selected.label : placeholder}
        </span>
        <span className="text-xs text-primary">{selected ? 'Đổi' : 'Chọn'}</span>
      </Button>
      {open && (
        <Dialog
          open
          onOpenChange={(o) => {
            if (!o) {
              setOpen(false)
              setQuery('')
              setFFacility(ALL)
              setFRoom(ALL)
              setFPerson(ALL)
              setFContact(ALL)
            }
          }}
        >
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>Mỗi mục kèm toàn bộ các lần chi đã gắn.</DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Input
                aria-label="Tìm"
                placeholder="Tìm theo tên"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {facilities.length > 0 && (
                  <FilterSelect
                    label="Lọc theo toà"
                    value={fFacility}
                    onChange={(v) => {
                      setFFacility(v)
                      setFRoom(ALL)
                    }}
                    items={[
                      { value: ALL, label: 'Mọi toà' },
                      ...facilities.map((f) => ({ value: f.id, label: f.name })),
                    ]}
                  />
                )}
                {rooms.length > 0 && (
                  <FilterSelect
                    label="Lọc theo phòng"
                    value={fRoom}
                    onChange={setFRoom}
                    disabled={needFacility}
                    items={[
                      { value: ALL, label: needFacility ? 'Chọn toà trước' : 'Mọi phòng' },
                      ...roomChoices.map((r) => ({ value: r.id, label: r.name })),
                    ]}
                  />
                )}
                {showPerson && (
                  <FilterSelect
                    label="Lọc theo người thực hiện"
                    value={fPerson}
                    onChange={setFPerson}
                    items={[
                      { value: ALL, label: 'Mọi người thực hiện' },
                      { value: '__none__', label: 'Chưa giao' },
                      ...personChoices.map((p) => ({ value: p.id, label: p.name })),
                    ]}
                  />
                )}
                {showContact && (
                  <FilterSelect
                    label="Lọc theo liên hệ"
                    value={fContact}
                    onChange={setFContact}
                    items={[
                      { value: ALL, label: 'Mọi liên hệ' },
                      { value: '__none__', label: 'Chưa gắn liên hệ' },
                      ...contactChoices.map((c) => ({ value: c.id, label: c.name })),
                    ]}
                  />
                )}
              </div>
            </div>
            {options.length === 0 && <p className="text-sm text-muted-foreground">{emptyText}</p>}
            <ul className="space-y-2">
              {noneLabel && (
                <li>
                  <button
                    type="button"
                    className="w-full rounded-lg border border-border/70 px-3 py-2 text-left text-sm hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                    onClick={() => {
                      onChange('')
                      setOpen(false)
                    }}
                  >
                    {noneLabel}
                  </button>
                </li>
              )}
              {shown.map((o) => {
                const rows = history[o.id] ?? []
                const total = rows.reduce((s, r) => s + r.amount, 0)
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      aria-pressed={o.id === value}
                      className={`w-full rounded-lg border px-3 py-2 text-left hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none ${
                        o.id === value ? 'border-primary bg-primary/5' : 'border-border/70'
                      }`}
                      onClick={() => {
                        onChange(o.id)
                        setOpen(false)
                      }}
                    >
                      <div className="text-sm font-medium">{o.label}</div>
                      {detail(o) && <div className="text-xs text-muted-foreground">{detail(o)}</div>}
                      {o.hint && <div className="text-xs text-muted-foreground">{o.hint}</div>}
                      {rows.length > 0 ? (
                        <div className="mt-1.5 space-y-0.5 border-t border-border/60 pt-1.5 text-xs text-muted-foreground tabular-nums">
                          {rows.map((r, i) => (
                            <div key={i} className="flex justify-between gap-3">
                              <span className="truncate">
                                {r.occurredOn}
                                {r.note ? ` · ${r.note}` : ''}
                              </span>
                              <span className="shrink-0">{formatVND(r.amount)}đ</span>
                            </div>
                          ))}
                          <div className="flex justify-between gap-3 font-medium text-foreground">
                            <span>Đã chi {rows.length} lần</span>
                            <span>{formatVND(total)}đ</span>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-1 text-xs text-muted-foreground">Chưa có lần chi nào</div>
                      )}
                    </button>
                  </li>
                )
              })}
              {shown.length === 0 && options.length > 0 && (
                <li className="text-sm text-muted-foreground">Không tìm thấy.</li>
              )}
            </ul>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
