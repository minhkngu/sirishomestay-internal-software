'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { searchCustomersAction } from '../server/customers/actions'
import type { CustomerPick, CustomerPurpose } from '../server/customers/service'

const STATUS_LABEL = { complete: 'Đủ', needs_info: 'Cần bổ sung' } as const

/**
 * Chọn khách đã có trong hệ thống thay vì gõ lại. Chỉ thấy các trường tối thiểu, lọc theo quyền ở máy chủ;
 * giấy tờ bị che nếu không đủ quyền. Chọn xong trả mã khách để gửi kèm biểu mẫu.
 */
export function CustomerPicker({
  purpose,
  facilityId,
  value,
  onChange,
}: {
  purpose: CustomerPurpose
  facilityId?: string
  value: CustomerPick | null
  onChange: (pick: CustomerPick | null) => void
}) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<CustomerPick[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (value || q.trim().length < 2) return
    let stale = false
    const timer = setTimeout(async () => {
      setBusy(true)
      const r = await searchCustomersAction({ q, purpose, facilityId })
      if (stale) return
      setBusy(false)
      if (r.ok) {
        setResults(r.data)
        setError(null)
      } else {
        setResults([])
        setError(r.error)
      }
    }, 250)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [q, purpose, facilityId, value])

  const searching = !value && q.trim().length >= 2
  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
        <span>
          Đã chọn khách có sẵn: <strong>{value.displayName}</strong>
          {value.document ? ` · ${value.document}` : ''} · {STATUS_LABEL[value.status]}
        </span>
        <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)}>
          Bỏ chọn
        </Button>
      </div>
    )
  }
  return (
    <div className="space-y-1.5">
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Khách đã từng ở? Tìm theo tên, số điện thoại hoặc giấy tờ"
        aria-label="Tìm khách có sẵn"
      />
      {searching && busy && <p className="text-xs text-muted-foreground">Đang tìm…</p>}
      {searching && error && <p className="text-xs text-destructive">{error}</p>}
      {searching && results.length > 0 && (
        <ul className="max-h-48 divide-y overflow-auto rounded-lg border text-sm">
          {results.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-muted/50"
                onClick={() => {
                  onChange(p)
                  setQ('')
                }}
              >
                <span>
                  {p.displayName}
                  {p.nationality ? ` · ${p.nationality}` : ''}
                  {p.document ? ` · ${p.document}` : ''}
                </span>
                <span className="text-xs text-muted-foreground">{STATUS_LABEL[p.status]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
