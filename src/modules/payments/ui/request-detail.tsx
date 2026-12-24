'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { FormDialog } from '@/components/form-dialog'
import { PageHeader } from '@/components/list/page-header'
import { useInRouteModal } from '@/components/route-modal-context'
import { Button } from '@/components/ui/button'
import { RowMoreMenu, type RowMenuItem } from '@/components/row-actions'
import { useConfirm } from '@/components/use-confirm'
import { formatTimeVN, VN_TIME_ZONE } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { AttachmentPhotos, FileUpload } from '@/modules/platform/ui'
import { approvePaymentRequestAction, deletePaymentRequestAction, resendPaymentRequestAction } from '../actions'
import {
  INTERNAL_TAG,
  bankText,
  canAdjustAmount,
  groupLabels,
  isLump,
  surchargeText,
  requestTotalBeforeAdjustment,
  groupOf,
  LINE_GROUP_LABELS,
  REQUEST_EVENT_LABELS,
  sourceHref,
  SOURCE_STATE_NOTES,
} from '../domain/payment-request'
import type { PaymentRequestDetail } from '../server/requests/service'
import type { RequestFormData } from '../server/requests/sources'
import { AdjustDialog } from './adjust-dialog'
import { DeletePaidDialog, PayDialog, ReturnDialog, useRequestAction } from './request-dialogs'
import { RequestForm } from './request-form'
import { StatusChip } from '@/components/status-chip'
import { RequestStatusChip } from './status'

/** `lineId`: ảnh của một khoản hoàn tiền khách; null là chứng từ chung của phiếu. */
export type RequestAttachment = { id: string; name: string; isImage: boolean; lineId: string | null }

const when = (date: Date) =>
  new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-border/50 py-2 text-[13px] last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  )
}

export function RequestDetail({
  request,
  attachments,
  formData,
  approvalOnly = false,
}: {
  request: PaymentRequestDetail
  attachments: RequestAttachment[]
  /** null khi người xem không sửa được phiếu. */
  formData: RequestFormData | null
  /** Mở từ trang Duyệt: chỉ duyệt, không có nút chi. Mở từ Đề nghị chi thì ngược lại: không duyệt. */
  approvalOnly?: boolean
}) {
  const router = useRouter()
  const inModal = useInRouteModal()
  const listHref = approvalOnly ? '/approvals' : '/payments'
  const [dialog, setDialog] = useState<'return' | 'pay' | 'edit' | 'deletePaid' | null>(null)
  const [adjusting, setAdjusting] = useState<number | 'total' | null>(null)
  const { lines } = request.data
  const lump = isLump(request.data)
  const { pending, run } = useRequestAction()
  const { ask, dialog: confirmDialog } = useConfirm()
  const version = { id: request.id, revision: request.revision }
  const { allowed } = request
  const open = setDialog
  // Phiếu chờ duyệt chỉ được quyết định (duyệt, từ chối, sửa giá) ở trang Duyệt.
  const decidable = approvalOnly || request.status !== 'pending'

  const general = attachments.filter((a) => !a.lineId)
  const images = general.filter((a) => a.isImage)
  const documents = general.filter((a) => !a.isImage)
  const linePhotos = (lineId: string | undefined) => (lineId ? attachments.filter((a) => a.lineId === lineId) : [])
  const photoCounts = Object.fromEntries(lines.flatMap((l) => (l.id ? [[l.id, linePhotos(l.id).length] as const] : [])))

  // Giống cột thao tác ở danh sách: một nút việc chính, còn lại gom vào ⋯.
  // Đề nghị chi chỉ theo dõi chi tiền: sửa phiếu, gửi lại, thêm ảnh làm ở trang Duyệt. Người không cần duyệt
  // (và quản trị viên) thì làm được ngay ở đây.
  const direct = !!formData?.selfApproves
  const waiting = request.status === 'pending' || request.status === 'returned'
  const toApprovals = !approvalOnly && (allowed.approve || (waiting && allowed.edit))
  const canEdit = allowed.edit && !!formData && (approvalOnly || (direct && request.status !== 'returned'))
  const resubmit = request.status === 'returned' && canEdit
  // Phiếu đang chờ mở ở Đề nghị chi thì không đính thêm ở đây; đã duyệt hoặc đã chi thì đính chứng từ chi.
  const attach = allowed.attach && (approvalOnly || !waiting || canEdit)
  // Người gửi mở phiếu đang chờ ở trang Duyệt: Sửa là nút hiện sẵn, không giấu trong ⋯.
  const editUpFront = canEdit && !resubmit && approvalOnly && !allowed.approve
  const menuItems: RowMenuItem[] = []
  if (allowed.resend && (approvalOnly || direct))
    menuItems.push({
      key: 'resend',
      label: request.resendAt ? `Gửi lại được từ ${formatTimeVN(request.resendAt)}` : 'Gửi duyệt lại',
      disabled: pending || !!request.resendAt,
      onSelect: () => run(() => resendPaymentRequestAction(request.id), 'Đã gửi duyệt lại', undefined, true),
    })
  if (canEdit && !resubmit && !editUpFront)
    menuItems.push({
      key: 'edit',
      label: 'Sửa',
      onSelect: () => open('edit'),
    })
  if (allowed.reject && decidable) menuItems.push({ key: 'reject', label: 'Từ chối', onSelect: () => open('return') })
  if (allowed.remove)
    menuItems.push({
      key: 'delete',
      label: 'Xoá',
      disabled: pending,
      onSelect: () =>
        request.status === 'paid'
          ? setDialog('deletePaid')
          : ask({
              title: 'Xoá phiếu này?',
              description: `${request.code}, ${formatVND(request.amount)} ₫. Chứng từ đính kèm cũng bị xoá, phiếu mất khỏi cả trang Duyệt.`,
              onConfirm: () =>
                run(
                  () => deletePaymentRequestAction(request.id),
                  'Đã xoá phiếu',
                  () => (inModal ? router.back() : router.push(listHref)),
                  true,
                ),
            }),
    })

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {!inModal && (
        <Link prefetch={false} href={listHref} className="text-[13px] text-muted-foreground hover:text-foreground">
          Quay lại danh sách
        </Link>
      )}
      <PageHeader
        title={`${request.code} · ${request.title}`}
        action={
          allowed.approve || allowed.reject || allowed.pay || allowed.edit || allowed.remove || allowed.resend ? (
            <>
              {toApprovals && (
                // Người duyệt và người gửi có thể tới đây từ nút "Mở phiếu" trên Telegram.
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={<Link prefetch={false} href={`/approvals/payments/${request.id}`} />}
                >
                  Mở ở trang Duyệt
                </Button>
              )}
              {allowed.approve && approvalOnly && (
                <Button
                  disabled={pending}
                  onClick={() => run(() => approvePaymentRequestAction(version), 'Đã duyệt', undefined, true)}
                >
                  Duyệt
                </Button>
              )}
              {allowed.pay && !approvalOnly && <Button onClick={() => open('pay')}>Đã chi</Button>}
              {resubmit && <Button onClick={() => open('edit')}>Sửa và gửi lại</Button>}
              {editUpFront && <Button onClick={() => open('edit')}>Sửa</Button>}
              {menuItems.length > 0 && <RowMoreMenu label={`Thao tác khác ${request.code}`} items={menuItems} />}
            </>
          ) : undefined
        }
      />

      {!approvalOnly && !direct && allowed.edit && request.status === 'pending' && (
        <p className="rounded-xl bg-muted/60 px-3 py-2 text-[13px] text-muted-foreground">
          Phiếu đang chờ duyệt. Ở đây không sửa được, chỉ xoá; cần sửa thì mở ở trang Duyệt.
        </p>
      )}
      {!direct && request.status === 'approved' && allowed.remove && (
        <p className="rounded-xl bg-muted/60 px-3 py-2 text-[13px] text-muted-foreground">
          Phiếu đã duyệt không sửa được. Sai thì xoá rồi lập lại, phiếu mới duyệt lại từ đầu.
        </p>
      )}

      {request.status === 'returned' && (
        <p
          role="alert"
          className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-[13px] text-[var(--status-danger-fg)]"
        >
          Bị từ chối: {request.returnReason}
        </p>
      )}

      <section className="rounded-2xl border border-border/80 bg-card px-4 py-1">
        <dl>
          <Row label="Số tiền">
            {requestTotalBeforeAdjustment(request.data) !== request.amount && (
              <s className="mr-2 font-normal text-muted-foreground tabular-nums">
                {formatVND(requestTotalBeforeAdjustment(request.data))}
              </s>
            )}
            <span className="text-base tabular-nums">{formatVND(request.amount)} ₫</span>
          </Row>
          <Row label="Trạng thái">
            <RequestStatusChip status={request.status} />
          </Row>
          <Row label="Loại">{groupLabels(lines)}</Row>
          {request.data.internal && (
            <Row label="Phạm vi">
              <StatusChip tone="plain">{INTERNAL_TAG}</StatusChip>
            </Row>
          )}
          {request.facilityName && <Row label="Cơ sở">{request.facilityName}</Row>}
          <Row label="Người nhận">
            {request.payee}
            {lines[0].payee.phone && `, ${lines[0].payee.phone}`}
          </Row>
          <Row label="Tài khoản">
            <span className="tabular-nums">{bankText(lines[0].payee) || 'Chưa có số tài khoản'}</span>
          </Row>
          <Row label="Người gửi">{request.creatorName}</Row>
          {request.note && <Row label="Ghi chú">{request.note}</Row>}
        </dl>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">{lines.length} khoản chi</h2>
        <ul className="rounded-2xl border border-border/80 bg-card px-4">
          {lines.map((line, index) => {
            const href = sourceHref(line)
            return (
              <li
                key={index}
                id={`khoan-${index + 1}`}
                className="scroll-mt-20 space-y-1 border-b border-border/50 py-3 text-[13px] last:border-0"
              >
                <div className="flex justify-between gap-4">
                  <p className="min-w-0 font-medium">{line.title}</p>
                  {!lump && (
                    <p className="shrink-0 font-semibold tabular-nums">
                      {line.adjustment && (
                        <s className="mr-2 font-normal text-muted-foreground">{formatVND(line.adjustment.from)}</s>
                      )}
                      {formatVND(line.amount)}
                    </p>
                  )}
                </div>
                {line.adjustment && (
                  <p>
                    Lý do điều chỉnh: <span className="font-medium">{line.adjustment.reason}</span>
                    <span className="text-muted-foreground">
                      {' '}
                      ({line.adjustment.byName}, {when(new Date(line.adjustment.at))})
                    </span>
                  </p>
                )}
                <p className="text-muted-foreground">
                  {[LINE_GROUP_LABELS[groupOf(line.type)], line.facilityName].filter(Boolean).join(', ')}
                  {href && line.sourceState === 'ok' && (
                    <>
                      {' · '}
                      <Link
                        prefetch={false}
                        href={href}
                        // Quay lại từ khoản gốc thì phiếu mở đúng dòng đang xem.
                        onClick={() => window.history.replaceState(window.history.state, '', `#khoan-${index + 1}`)}
                        className="font-medium text-primary underline-offset-2 hover:underline"
                      >
                        Mở khoản gốc
                      </Link>
                    </>
                  )}
                  {line.sourceState && line.sourceState !== 'ok' && <> · {SOURCE_STATE_NOTES[line.sourceState]}</>}
                </p>
                {(line.note || line.id) && (
                  <div className="space-y-1.5 pt-1">
                    {line.note && <p className="whitespace-pre-line">Ghi chú: {line.note}</p>}
                    {linePhotos(line.id).length > 0 ? (
                      <AttachmentPhotos photos={linePhotos(line.id)} readOnly={!attach} />
                    ) : (
                      line.type === 'manual_refund' && (
                        <p className="font-medium text-destructive">Chưa có hình ảnh, phiếu chưa duyệt được.</p>
                      )
                    )}
                    {attach && line.id && (
                      <FileUpload
                        ownerType="payment_request"
                        ownerId={request.id}
                        meta={{ lineId: line.id }}
                        accept="image/*"
                        multiple
                        variant="outline"
                        size="sm"
                        label="Thêm ảnh"
                      />
                    )}
                  </div>
                )}
                {allowed.adjust && decidable && !lump && canAdjustAmount(line.type) && (
                  <Button variant="outline" size="sm" onClick={() => setAdjusting(index)}>
                    Điều chỉnh giá
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
        {!!request.data.surcharge && (
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-border/80 bg-card px-4 py-3 text-[13px]">
            <p className="font-medium">{surchargeText(request.data.surcharge, request.data.surchargeNote)}</p>
            <p className="font-semibold tabular-nums">Tổng {formatVND(request.amount)} ₫</p>
          </div>
        )}
        {lump && (
          <div className="space-y-1 rounded-2xl border border-border/80 bg-card px-4 py-3 text-[13px]">
            <div className="flex items-center justify-between gap-4">
              <p className="font-medium">Tổng</p>
              <p className="font-semibold tabular-nums">
                {request.data.lumpAdjustment && (
                  <s className="mr-2 font-normal text-muted-foreground">
                    {formatVND(request.data.lumpAdjustment.from)}
                  </s>
                )}
                {formatVND(request.amount)} ₫
              </p>
            </div>
            {request.data.lumpAdjustment && (
              <p>
                Lý do điều chỉnh: <span className="font-medium">{request.data.lumpAdjustment.reason}</span>
                <span className="text-muted-foreground">
                  {' '}
                  ({request.data.lumpAdjustment.byName}, {when(new Date(request.data.lumpAdjustment.at))})
                </span>
              </p>
            )}
            {allowed.adjust && decidable && (
              <Button variant="outline" size="sm" onClick={() => setAdjusting('total')}>
                Điều chỉnh tổng
              </Button>
            )}
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Chứng từ</h2>
        {images.length > 0 && <AttachmentPhotos photos={images} readOnly={!attach} />}
        {documents.map((d) => (
          <a
            key={d.id}
            href={`/api/files/${d.id}`}
            target="_blank"
            rel="noreferrer"
            className="block text-[13px] font-medium text-primary underline-offset-2 hover:underline"
          >
            {d.name || 'Tệp PDF'}
          </a>
        ))}
        {general.length === 0 && <p className="text-[13px] text-muted-foreground">Chưa có chứng từ.</p>}
        {attach && (
          <FileUpload
            ownerType="payment_request"
            ownerId={request.id}
            accept="image/*,application/pdf"
            multiple
            variant="outline"
            size="sm"
            label="Thêm chứng từ"
          />
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Lịch sử</h2>
        <ol className="space-y-2 border-l border-border pl-4">
          {[...request.events].reverse().map((event) => (
            <li key={event.id} className="text-[13px]">
              <p className="font-medium">{REQUEST_EVENT_LABELS[event.action] ?? event.action}</p>
              <p className="text-muted-foreground">
                {event.actorName}, {when(event.createdAt)}
              </p>
              {event.note && <p className="whitespace-pre-line">{event.note}</p>}
            </li>
          ))}
        </ol>
      </section>

      <ReturnDialog target={dialog === 'return' ? version : null} onClose={() => setDialog(null)} />
      <PayDialog target={dialog === 'pay' ? request : null} onClose={() => setDialog(null)} />
      <DeletePaidDialog
        target={dialog === 'deletePaid' ? request : null}
        onClose={() => setDialog(null)}
        onDone={() => (inModal ? router.back() : router.push(listHref))}
      />

      {formData && (
        <FormDialog title="Sửa phiếu" open={dialog === 'edit'} onOpenChange={(o) => !o && setDialog(null)}>
          {dialog === 'edit' && (
            <RequestForm options={formData} editing={request} linePhotos={photoCounts} onDone={() => setDialog(null)} />
          )}
        </FormDialog>
      )}
      <AdjustDialog
        target={
          adjusting === null
            ? null
            : adjusting === 'total'
              ? { ...version, title: 'Tổng của phiếu', amount: request.amount }
              : { ...version, index: adjusting, title: lines[adjusting].title, amount: lines[adjusting].amount }
        }
        onClose={() => setAdjusting(null)}
      />
      {confirmDialog}
    </div>
  )
}
