import Link from 'next/link'
import { EmptyState } from '@/components/list/empty-state'
import { FilterChips } from '@/components/list/filter-chips'
import { PageHeader } from '@/components/list/page-header'
import { SummaryStrip } from '@/components/list/summary-strip'
import { StatusChip, type StatusTone } from '@/components/status-chip'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  APPROVAL_KIND_LABELS,
  APPROVAL_KINDS,
  type ApprovalItem,
  type ApprovalKind,
  type ApprovalState,
} from '@/domain/approvals'
import { formatDateVN, formatTimeVN, todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import type { Approvals } from '../server/service'
import { ApprovalActions } from './approval-actions'

export type ApprovalTab = 'waiting' | 'history'

const TONES: Record<ApprovalState, StatusTone> = { waiting: 'warn', done: 'ok', rejected: 'danger' }

/** Giờ trong ngày 00:00 là mốc thay cho ngày không rõ giờ (khoản ứng cũ): chỉ hiện ngày. */
const dateText = (iso: string) => {
  const at = new Date(iso)
  return formatTimeVN(at).startsWith('00:00 ') ? formatDateVN(todayVN(at)) : formatTimeVN(at)
}

function href(tab: ApprovalTab, kind: ApprovalKind | 'all') {
  return `/approvals?tab=${tab}${kind === 'all' ? '' : `&kind=${kind}`}`
}

/** Trang Duyệt: đơn đang chờ và lịch sử đã duyệt, từ chối, đã chi của mọi loại đơn. */
export function ApprovalList({
  approvals,
  tab,
  kind,
}: {
  approvals: Approvals
  tab: ApprovalTab
  kind: ApprovalKind | 'all'
}) {
  const source = tab === 'waiting' ? approvals.waiting : approvals.history
  const rows = kind === 'all' ? source : source.filter((i) => i.kind === kind)
  const mine = approvals.waiting.filter((i) => i.action !== null).length
  const history = tab === 'history'

  return (
    <div className="space-y-4">
      <PageHeader title="Duyệt" />
      <SummaryStrip
        items={[
          { label: 'Cần xử lý ngay', value: String(mine), unit: 'đơn' },
          { label: 'Đang chờ', value: String(approvals.waiting.length), unit: 'đơn' },
          { label: 'Đã xử lý', value: String(approvals.history.length), unit: 'đơn' },
        ]}
      />
      <FilterChips
        items={(['waiting', 'history'] as const).map((t) => ({
          label: t === 'waiting' ? 'Cần xử lý' : 'Lịch sử',
          count: t === 'waiting' ? approvals.waiting.length : approvals.history.length,
          href: href(t, kind),
          active: t === tab,
        }))}
      />
      <FilterChips
        items={(['all', ...APPROVAL_KINDS] as const).map((k) => ({
          label: k === 'all' ? 'Mọi loại' : APPROVAL_KIND_LABELS[k],
          count: k === 'all' ? source.length : source.filter((i) => i.kind === k).length,
          href: href(tab, k),
          active: k === kind,
        }))}
      />
      {rows.length === 0 ? (
        <EmptyState title={history ? 'Chưa có đơn nào được xử lý' : 'Không có đơn nào đang chờ'} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
          <Table data-cards className="lg:[&_td]:px-2 lg:[&_th]:px-2">
            <TableHeader>
              <TableRow>
                <TableHead>Thao tác</TableHead>
                <TableHead>Mã đơn</TableHead>
                <TableHead>Loại</TableHead>
                <TableHead>Nội dung</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead>Cơ sở</TableHead>
                <TableHead>Chi tiết</TableHead>
                <TableHead className="text-right">Số tiền</TableHead>
                <TableHead>Người gửi</TableHead>
                <TableHead>Ngày gửi</TableHead>
                {history && <TableHead>Người xử lý</TableHead>}
                {history && <TableHead>Ngày xử lý</TableHead>}
                {history && <TableHead>Lý do từ chối</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody className="tabular-nums">
              {rows.map((item) => (
                <Row key={item.key} item={item} history={history} />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}

const DASH = <span className="text-muted-foreground">—</span>

function Row({ item, history }: { item: ApprovalItem; history: boolean }) {
  return (
    <TableRow>
      <TableCell>
        <ApprovalActions item={item} />
      </TableCell>
      <TableCell className="text-muted-foreground">{item.code || DASH}</TableCell>
      <TableCell>
        <StatusChip tone="plain">{APPROVAL_KIND_LABELS[item.kind]}</StatusChip>
      </TableCell>
      <TableCell className="min-w-[13rem] max-w-[22rem] whitespace-normal">
        <Link href={item.href} className="font-medium underline-offset-2 hover:underline">
          {item.title}
        </Link>
      </TableCell>
      <TableCell>
        <StatusChip tone={TONES[item.state]}>{item.stateLabel}</StatusChip>
      </TableCell>
      <TableCell>{item.places || DASH}</TableCell>
      <TableCell className="min-w-[12rem] max-w-[18rem] whitespace-normal">{item.detail || DASH}</TableCell>
      <TableCell className="text-right">{item.amount === null ? DASH : `${formatVND(item.amount)} ₫`}</TableCell>
      <TableCell>{item.requesterName || DASH}</TableCell>
      <TableCell>{dateText(item.createdAt)}</TableCell>
      {history && <TableCell>{item.decidedByName || DASH}</TableCell>}
      {history && <TableCell>{item.decidedAt ? dateText(item.decidedAt) : DASH}</TableCell>}
      {history && (
        <TableCell className="max-w-[16rem] whitespace-normal text-destructive">{item.reason || DASH}</TableCell>
      )}
    </TableRow>
  )
}
