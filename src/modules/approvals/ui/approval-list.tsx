import Link from 'next/link'
import { EmptyState } from '@/components/list/empty-state'
import { FilterChips } from '@/components/list/filter-chips'
import { PageHeader } from '@/components/list/page-header'
import { StatusChip } from '@/components/status-chip'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { APPROVAL_KIND_LABELS, APPROVAL_KINDS, type ApprovalItem, type ApprovalKind } from '@/domain/approvals'
import { formatVND } from '@/domain/money'
import type { Approvals } from '../server/service'
import { ApprovalActions } from './approval-actions'
import { ApprovalRow } from './approval-row'
import { dateText, KIND_TONES, STATE_TONES } from './format'

export const APPROVAL_TABS = ['todo', 'rejected', 'sent', 'watching', 'history'] as const
export type ApprovalTab = (typeof APPROVAL_TABS)[number]

const TAB_LABELS: Record<ApprovalTab, string> = {
  todo: 'Cần tôi duyệt',
  rejected: 'Bị từ chối',
  sent: 'Tôi đã gửi',
  watching: 'Đang chờ người khác',
  history: 'Lịch sử',
}
const EMPTY_TITLES: Record<ApprovalTab, string> = {
  todo: 'Không có đơn nào chờ bạn duyệt',
  rejected: 'Không có đơn nào bị từ chối cần sửa',
  sent: 'Bạn không có đơn nào đang chờ',
  watching: 'Không có đơn nào đang chờ người khác',
  history: 'Chưa có đơn nào được duyệt hay từ chối',
}

function href(tab: ApprovalTab, kind: ApprovalKind | 'all') {
  return `/approvals?tab=${tab}${kind === 'all' ? '' : `&kind=${kind}`}`
}

/** Trang Duyệt: đơn đang tới tay người xem, đơn họ đã gửi và lịch sử, của mọi loại đơn. */
export function ApprovalList({
  approvals,
  tab,
  kind,
}: {
  approvals: Approvals
  tab: ApprovalTab
  kind: ApprovalKind | 'all'
}) {
  const source = approvals[tab]
  const rows = kind === 'all' ? source : source.filter((i) => i.kind === kind)
  // "Bị từ chối" và "Đang chờ người khác" không phải ai cũng có, nên ẩn khi trống.
  const optional: ApprovalTab[] = ['rejected', 'watching']
  const tabs = APPROVAL_TABS.filter((t) => !optional.includes(t) || approvals[t].length > 0 || t === tab)
  // Mỗi cột một thông tin; cột không dòng nào có dữ liệu thì ẩn cho bảng đỡ chật.
  const columns: Columns = {
    history: tab === 'history',
    kind: kind === 'all',
    code: rows.some((i) => i.code),
    places: rows.some((i) => i.places),
    amount: rows.some((i) => i.amount !== null),
    reason: (tab === 'history' || tab === 'rejected') && rows.some((i) => i.reason),
    // Lịch sử chỉ để xem; sửa đơn bị từ chối ở mục "Bị từ chối".
    actions: tab !== 'history' && rows.some((i) => i.action !== null || i.canWithdraw || i.blockedReason),
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Duyệt" />
      <FilterChips
        items={tabs.map((t) => ({
          label: TAB_LABELS[t],
          count: approvals[t].length,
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
        <EmptyState title={EMPTY_TITLES[tab]} />
      ) : (
        // Đổi bộ cột thì dựng lại bảng: nút ⋯ được chèn thêm vào DOM, không thì ô của nó lạc vào giữa các cột mới.
        <div
          key={Object.values(columns).join()}
          className="overflow-x-auto rounded-2xl border border-border/80 bg-card"
        >
          {/* Dưới lg mỗi đơn là một khối đọc từ trên xuống; thứ tự khối đặt bằng `order`. */}
          <Table className="max-lg:block lg:max-2xl:text-[13px] lg:[&_td]:px-1.5 lg:[&_th]:px-1.5">
            <TableHeader className="max-lg:hidden">
              <TableRow>
                {columns.actions && <TableHead aria-label="Thao tác" />}
                {columns.kind && <TableHead>Loại</TableHead>}
                {columns.code && <TableHead>Mã</TableHead>}
                <TableHead>Nội dung</TableHead>
                {columns.amount && <TableHead className="text-right">Số tiền</TableHead>}
                {columns.places && <TableHead>Cơ sở</TableHead>}
                <TableHead>Chi tiết</TableHead>
                <TableHead>Người gửi</TableHead>
                {columns.history ? (
                  <>
                    <TableHead>Trạng thái</TableHead>
                    <TableHead>Người xử lý</TableHead>
                    <TableHead>Ngày xử lý</TableHead>
                    {columns.reason && <TableHead>Lý do từ chối</TableHead>}
                  </>
                ) : (
                  <>
                    <TableHead>Ngày gửi</TableHead>
                    {columns.reason && <TableHead>Lý do từ chối</TableHead>}
                  </>
                )}
              </TableRow>
            </TableHeader>
            <TableBody className="tabular-nums max-lg:block">
              {rows.map((item) => (
                <Row key={item.key} item={item} columns={columns} />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}

const DASH = <span className="text-muted-foreground">—</span>

/**
 * Mỗi ô một dòng, bảng dài hơn khung thì cuộn ngang. Chữ rất dài cắt ở 28rem (rê chuột hiện đủ); trên thẻ điện thoại
 * (không có chuột) hiện hết.
 */
function Clipped({ text, className }: { text: string; className?: string }) {
  return (
    <span title={text} className={cn('whitespace-normal lg:block lg:max-w-md lg:truncate', className)}>
      {text}
    </span>
  )
}

type Columns = Record<'history' | 'kind' | 'code' | 'places' | 'amount' | 'reason' | 'actions', boolean>

/** Chữ phụ trên điện thoại. */
const META = 'max-lg:text-[13px] max-lg:text-muted-foreground'
/** Vạch ngăn giữa hai mẩu phụ trên cùng một dòng điện thoại. */
const AFTER = 'max-lg:border-l max-lg:border-border max-lg:pl-2'

function Row({ item, columns }: { item: ApprovalItem; columns: Columns }) {
  return (
    // Sao chép, chia sẻ dòng đề nghị chi thì đưa link phiếu gốc, không phải popup chỉ-duyệt của trang này.
    <ApprovalRow
      href={item.href}
      recordHref={item.kind === 'payment' ? `/payments/${item.id}` : undefined}
      className="max-lg:relative max-lg:flex max-lg:flex-wrap max-lg:items-center max-lg:gap-x-2 max-lg:gap-y-1 max-lg:px-4 max-lg:py-3.5 max-lg:[&>td]:p-0 max-lg:[&>td]:whitespace-normal max-lg:[&>[data-share-cell]]:absolute max-lg:[&>[data-share-cell]]:right-1 max-lg:[&>[data-share-cell]]:bottom-1"
    >
      {columns.actions && (
        // Nút ở đầu dòng để thấy ngay trên máy tính; điện thoại xuống đáy khối, hai nút to bằng nhau.
        <TableCell
          className={cn(
            'max-lg:order-10 max-lg:basis-full max-lg:pt-2! max-lg:[&_[data-row-actions]>[data-slot=button]]:h-11 max-lg:[&_[data-row-actions]>[data-slot=button]]:flex-1 [&>[data-row-actions]]:justify-start',
            !item.action && !item.canWithdraw && !item.blockedReason && 'max-lg:hidden',
          )}
        >
          <ApprovalActions item={item} />
        </TableCell>
      )}
      {columns.kind && (
        <TableCell className="max-lg:order-1">
          <StatusChip tone={KIND_TONES[item.kind]}>{APPROVAL_KIND_LABELS[item.kind]}</StatusChip>
        </TableCell>
      )}
      {columns.code && (
        <TableCell className={cn('whitespace-nowrap max-lg:order-2', META, !item.code && 'max-lg:hidden')}>
          {item.code || DASH}
          {item.tag && (
            <StatusChip tone="plain" className="ml-1.5">
              {item.tag}
            </StatusChip>
          )}
        </TableCell>
      )}
      <TableCell className="max-lg:order-4 max-lg:basis-full">
        <Link
          prefetch={false}
          href={item.href}
          scroll={false}
          title={item.title}
          className="font-medium underline-offset-2 hover:underline max-lg:text-[15px] max-lg:font-semibold lg:block lg:max-w-md lg:truncate"
        >
          {item.title}
        </Link>
      </TableCell>
      {/* Số tiền đứng sớm để thấy được mà không phải cuộn ngang. */}
      {columns.amount && (
        <TableCell
          className={cn(
            'text-right max-lg:order-3 max-lg:ml-auto max-lg:text-base max-lg:font-semibold',
            item.amount === null && 'max-lg:hidden',
          )}
        >
          {item.amount === null ? DASH : `${formatVND(item.amount)} ₫`}
        </TableCell>
      )}
      {columns.places && (
        <TableCell className={cn('max-lg:order-5', META, !item.places && 'max-lg:hidden')}>
          {item.places ? <Clipped text={item.places} /> : DASH}
        </TableCell>
      )}
      <TableCell
        className={cn(
          'max-lg:order-6 max-lg:min-w-0 max-lg:flex-1 max-lg:basis-0',
          META,
          item.places && AFTER,
          !item.detail && 'max-lg:hidden',
        )}
      >
        {item.detail ? <Clipped text={item.detail} className="max-lg:block max-lg:truncate" /> : DASH}
      </TableCell>
      {/* Ngắt dòng cho khối điện thoại; máy tính không có ô này. */}
      <td aria-hidden className="h-0 basis-full max-lg:order-7 lg:hidden" />
      <TableCell className={cn('max-lg:order-8', META, columns.history && 'max-lg:hidden')}>
        {item.requesterName || DASH}
      </TableCell>
      {columns.history ? (
        <>
          <TableCell title={item.reason || undefined} className="max-lg:order-8">
            <StatusChip tone={STATE_TONES[item.state]}>{item.stateLabel}</StatusChip>
          </TableCell>
          <TableCell className={cn('max-lg:order-8', META, !item.decidedByName && 'max-lg:hidden')}>
            {item.decidedByName || DASH}
          </TableCell>
          <TableCell
            title={item.decidedByName || undefined}
            className={cn('max-lg:order-8', META, AFTER, !item.decidedAt && 'max-lg:hidden')}
          >
            {item.decidedAt ? dateText(item.decidedAt) : DASH}
          </TableCell>
          {columns.reason && (
            <TableCell className={cn('max-lg:order-9 max-lg:basis-full', !item.reason && 'max-lg:hidden')}>
              {item.reason ? <Clipped text={item.reason} className="text-destructive" /> : DASH}
            </TableCell>
          )}
        </>
      ) : (
        <>
          <TableCell className={cn('max-lg:order-8', META, AFTER)}>
            <span className="lg:hidden">gửi </span>
            {dateText(item.createdAt)}
          </TableCell>
          {columns.reason && (
            <TableCell className={cn('max-lg:order-9 max-lg:basis-full', !item.reason && 'max-lg:hidden')}>
              <Clipped text={item.reason} className="text-destructive" />
            </TableCell>
          )}
        </>
      )}
    </ApprovalRow>
  )
}
