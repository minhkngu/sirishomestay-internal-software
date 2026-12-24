'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { decideReviewAction } from '../server/customers/actions'
import type { ReviewAction, ReviewItemView } from '../server/customers/review'

const KIND_LABEL: Record<ReviewItemView['kind'], string> = {
  possible_duplicate: 'Có thể là cùng một người',
  id_conflict: 'Giấy tờ trùng nhưng thông tin lệch',
  missing_info: 'Thiếu thông tin',
  out_of_scope: 'Khớp hồ sơ ngoài phạm vi người nhập',
  duplicate_in_stay: 'Một người xuất hiện hai lần trong một lượt',
  map_mismatch: 'Liên kết lệch sau khi chuyển dữ liệu',
}
const ROLE_LABEL = { a: 'Hồ sơ A', b: 'Hồ sơ B', row: 'Dòng của lượt', other_row: 'Dòng còn lại' } as const
const DECISION_LABEL: Record<string, string> = {
  merged: 'Đã gộp',
  kept_separate: 'Giữ riêng',
  same_person: 'Cùng một người',
  two_people: 'Hai người khác nhau',
  linked: 'Đã nối',
  rejected: 'Từ chối',
  completed: 'Đã bổ sung đủ',
}

/** Hàng chờ đối chiếu. Mỗi quyết định cần lý do; máy chủ kiểm lại quyền và trạng thái khi xác nhận. */
export function CustomerReview({ items }: { items: ReviewItemView[] }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [asking, setAsking] = useState<({ itemId: string } & ReviewAction) | null>(null)
  const [note, setNote] = useState('')
  const [idNumber, setIdNumber] = useState('')

  function submit() {
    if (!asking) return
    const payload: Record<string, unknown> = { ...asking.action, note }
    if (asking.needsId) payload.idNumber = idNumber
    start(async () => {
      const r = await decideReviewAction(asking.itemId, payload)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      toast.success('Đã ghi quyết định')
      setAsking(null)
      setNote('')
      setIdNumber('')
      router.refresh()
    })
  }

  if (items.length === 0) return <p className="text-sm text-muted-foreground">Không có mục nào cần đối chiếu.</p>
  return (
    <>
      <ul className="space-y-3">
        {items.map((it) => (
          <li key={it.id} className="rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">{KIND_LABEL[it.kind]}</p>
              <span className="text-xs text-muted-foreground">
                {it.status === 'open'
                  ? 'Đang chờ'
                  : `${DECISION_LABEL[it.decision ?? ''] ?? 'Đã xử lý'}${it.note ? ` · ${it.note}` : ''}`}
              </span>
            </div>
            <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
              {it.subjects.map((s, i) => (
                <li key={i} className="rounded bg-muted/50 px-2 py-1">
                  <span className="text-xs text-muted-foreground">{ROLE_LABEL[s.role]}: </span>
                  {s.name || '—'}
                  {s.nationality ? ` · ${s.nationality}` : ''}
                  {s.idMasked ? ` · ${s.idMasked}` : ''}
                </li>
              ))}
            </ul>
            {it.fix && (
              <div className="mt-2 space-y-1 text-sm">
                <ul className="list-disc pl-5 text-muted-foreground">
                  {it.fix.missing.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
                <Link
                  prefetch={false}
                  href={`/tenants/${it.fix.tenantId}`}
                  className="font-medium text-primary hover:underline"
                >
                  Mở hồ sơ để bổ sung
                </Link>
                <p className="text-xs text-muted-foreground">Mục tự đóng khi hồ sơ được bổ sung đủ.</p>
              </div>
            )}
            {it.status === 'open' && (
              <div className="mt-3 flex flex-wrap gap-2">
                {it.actions.map((a) => (
                  <Button key={a.label} size="sm" variant="outline" onClick={() => setAsking({ itemId: it.id, ...a })}>
                    {a.label}
                  </Button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
      <Dialog open={!!asking} onOpenChange={(o) => !o && setAsking(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{asking?.label}</DialogTitle>
            <DialogDescription>Nhập lý do. Quyết định được ghi cùng người xử lý và thời điểm.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {asking?.needsId && (
              <Input
                placeholder="Số giấy tờ đúng của người này"
                value={idNumber}
                onChange={(e) => setIdNumber(e.target.value)}
              />
            )}
            <Input placeholder="Lý do" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAsking(null)}>
              Huỷ
            </Button>
            <Button disabled={pending || !note.trim() || (!!asking?.needsId && !idNumber.trim())} onClick={submit}>
              Xác nhận
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
