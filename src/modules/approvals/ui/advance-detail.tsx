'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'
import { useInRouteModal } from '@/components/route-modal-context'
import { StatusChip } from '@/components/status-chip'
import type { ApprovalItem } from '@/domain/approvals'
import { formatVND } from '@/domain/money'
import { ApprovalActions } from './approval-actions'
import { dateText, STATE_TONES } from './format'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-border/50 py-2 text-[13px] last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-medium break-words">{children}</dd>
    </div>
  )
}

/** Chi tiết một khoản ứng trong popup: đủ thông tin để quyết định, nút thao tác ở đáy. */
export function AdvanceDetail({ item }: { item: ApprovalItem }) {
  const router = useRouter()
  const inModal = useInRouteModal()
  const leave = () => (inModal ? router.back() : router.replace('/approvals'))
  return (
    <div className="space-y-4">
      <dl className="rounded-2xl border border-border/80 bg-card px-4 py-1">
        <Row label="Nhân viên">{item.title}</Row>
        <Row label="Số tiền">
          <span className="text-base tabular-nums">{formatVND(item.amount ?? 0)} ₫</span>
        </Row>
        <Row label="Ứng tối đa đến hôm nay">
          {item.advanceLimit ? (
            <>
              <span className="tabular-nums">{formatVND(item.advanceLimit.max)} ₫</span>
              <span className="block text-xs font-normal text-muted-foreground">
                Lương đã làm {formatVND(item.advanceLimit.earned)} − đã ứng và chờ chi{' '}
                {formatVND(item.advanceLimit.owed)}
              </span>
            </>
          ) : (
            <span className="font-normal text-muted-foreground">Chưa đủ dữ liệu lương</span>
          )}
        </Row>
        <Row label="Trạng thái">
          <StatusChip tone={STATE_TONES[item.state]}>{item.stateLabel}</StatusChip>
        </Row>
        <Row label="Chi tiết">{item.detail}</Row>
        {item.note && !item.detail.includes(item.note) && <Row label="Lý do ứng">{item.note}</Row>}
        <Row label="Người gửi">
          {item.requesterName}, {dateText(item.createdAt)}
        </Row>
        {item.decidedByName && <Row label="Người duyệt">{item.decidedByName}</Row>}
        {item.decidedAt && (
          <Row label={item.state === 'rejected' ? 'Từ chối lúc' : 'Duyệt lúc'}>{dateText(item.decidedAt)}</Row>
        )}
        {item.reason && (
          <Row label="Lý do từ chối">
            <span className="text-destructive">{item.reason}</span>
          </Row>
        )}
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {item.recordHref ? (
          <Link
            prefetch={false}
            href={item.recordHref}
            className="text-[13px] font-medium text-primary underline-offset-2 hover:underline"
          >
            Xem trong bảng ứng lương
          </Link>
        ) : (
          <span />
        )}
        <ApprovalActions item={item} onWithdrawn={leave} />
      </div>
    </div>
  )
}
