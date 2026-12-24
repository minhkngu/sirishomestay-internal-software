'use client'

import { DateField } from '@/components/date-field'
import { useRef, useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import {
  ArrowsLeftRightIcon as ArrowLeftRight,
  CalendarPlusIcon as CalendarPlus,
  NotePencilIcon as FilePenLine,
  DotsThreeIcon as MoreHorizontal,
  ArrowCounterClockwiseIcon as RotateCcw,
  TrashIcon as Trash2,
  UserPlusIcon as UserRoundPlus,
  StopCircleIcon as CircleStop,
} from '@phosphor-icons/react/ssr'
import {
  DetailDeleteButton,
  DetailEditButton,
  RowActions,
  RowDeleteButton,
  RowEditButton,
  RowMoreMenu,
} from '@/components/row-actions'
import { Button, buttonVariants } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  cancelDepositContractAction,
  quickContractDataAction,
  previewContractRestoreAction,
  restoreContractAction,
} from '../../server/contracts/actions'
import { cancelRoomChangeAction, createAssignmentAction } from '../../server/addenda/actions'
import { ContractEditActions, type RenderCreateFee, type RenderCreatePerson } from './contract-edit-actions'
import { ExtensionDialog } from './extension-dialog'
import { TerminationWizard } from './termination-wizard'
import { RoomChangeWizard } from './room-change-dialog'
import { BareSelect } from './contract-form-ui'

type Action = 'edit' | 'delete' | 'cancel' | 'termination' | 'assignment' | 'extension' | 'transfer' | 'restore'
type Data = Extract<Awaited<ReturnType<typeof quickContractDataAction>>, { ok: true }>['data']
type Preview = Extract<Awaited<ReturnType<typeof previewContractRestoreAction>>, { ok: true }>['data']
const ACTIONS = [
  { key: 'edit', label: 'Sửa hợp đồng', icon: FilePenLine },
  { key: 'delete', label: 'Xóa hợp đồng', icon: Trash2 },
  { key: 'cancel', label: 'Huỷ hợp đồng cọc', icon: CircleStop },
  { key: 'termination', label: 'Thanh lý hợp đồng', icon: CircleStop },
  { key: 'assignment', label: 'Chuyển nhượng hợp đồng', icon: UserRoundPlus },
  { key: 'extension', label: 'Gia hạn hợp đồng', icon: CalendarPlus },
  { key: 'transfer', label: 'Chuyển phòng', icon: ArrowLeftRight },
  { key: 'restore', label: 'Khôi phục hợp đồng', icon: RotateCcw },
] as const

export function ContractRowActions({
  id,
  kind,
  active,
  canDelete,
  canWrite = true,
  redirectAfterDelete,
  canCancelDeposit = false,
  presentation = 'row',
  renderCreatePerson,
  renderCreateFee,
}: {
  id: string
  kind: 'lease' | 'deposit'
  active: boolean
  canDelete: boolean
  /** Không có quyền Sửa hợp đồng thì không hiện thao tác nào. */
  canWrite?: boolean
  redirectAfterDelete?: string
  /** Hợp đồng cọc còn chờ thì cho huỷ (mất cọc hoặc hoàn cọc). */
  canCancelDeposit?: boolean
  /** 'row' xếp mọi thao tác thành một hàng biểu tượng; 'detail' đưa thao tác chính ra nút có nhãn, phần còn lại vào menu. */ presentation?:
    'row' | 'detail'
  /** Các mục sửa kèm theo (phí phát sinh, mẫu hoá đơn, giấy tờ, sổ cọc...) do tầng route cấp vì chúng thuộc nhiều tính năng. */ renderCreatePerson?: RenderCreatePerson
  renderCreateFee?: RenderCreateFee
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [action, setAction] = useState<Action | null>(null)
  const [data, setData] = useState<Data | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [error, setError] = useState('')
  const [recipient, setRecipient] = useState('')
  const [cancelOutcome, setCancelOutcome] = useState<'forfeit' | 'refund'>('refund')
  const [date, setDate] = useState('')
  const [pending, start] = useTransition()
  // Nạp dữ liệu từ lúc rê chuột/focus vào biểu tượng để popup có nội dung ngay khi bấm
  const prefetched = useRef<ReturnType<typeof quickContractDataAction> | null>(null)
  const prefetch = () => {
    prefetched.current ??= quickContractDataAction(kind, id)
  }
  const close = () => {
    prefetched.current = null
    setAction(null)
    setData(null)
    setPreview(null)
    setError('')
    router.refresh()
  }
  /** Lưu xong: đóng popup sửa và mở lại hợp đồng vừa sửa (đang ở chính hợp đồng đó thì chỉ làm mới). */
  const saved = () => {
    close()
    if (pathname !== `/contracts/${id}`) router.push(`/contracts/${id}`)
  }
  const open = (next: Action) => {
    setAction(next)
    setData(null)
    setPreview(null)
    setError('')
    setRecipient('')
    setDate('')
    start(async () => {
      if (next === 'cancel') return
      if (next === 'restore') {
        const result = await previewContractRestoreAction(kind, id)
        if (result.ok) setPreview(result.data)
        else setError(result.error)
      } else {
        const result = await (prefetched.current ?? quickContractDataAction(kind, id))
        prefetched.current = null
        if (result.ok) {
          setData(result.data)
          setDate(result.data.form?.today ?? '')
        } else setError(result.error)
      }
    })
  }
  const label = ACTIONS.find((item) => item.key === action)?.label ?? ''
  // Menu nổi: cần đục hoàn toàn, không dùng backdrop blur của component dùng chung.
  const menuClass =
    'w-max min-w-56 [&_[role=menuitem]]:whitespace-nowrap border-border/80 bg-popover shadow-lg backdrop-blur-none' // taste-skill-ignore
  const available = ACTIONS.filter(
    (item) =>
      (item.key !== 'delete' || canDelete) &&
      (item.key !== 'cancel' || (kind === 'deposit' && canCancelDeposit)) &&
      (item.key !== 'edit' || kind !== 'lease' || active) &&
      (!['termination', 'assignment', 'extension', 'transfer'].includes(item.key) || (kind === 'lease' && active)),
  )
  // Sửa và Xoá là nút riêng; menu chỉ giữ các thao tác khác (thanh lý, gia hạn, chuyển phòng…)
  const others = available.filter((item) => item.key !== 'edit' && item.key !== 'delete')
  if (!canWrite) return null
  const canEdit = kind !== 'lease' || active
  return (
    <>
      {presentation === 'row' ? (
        <RowActions className="justify-start">
          <RowMoreMenu
            items={others.map((item) => ({
              key: item.key,
              label: item.label,
              icon: <item.icon className="size-4" />,
              onSelect: () => open(item.key),
            }))}
          />
          {canEdit && (
            <RowEditButton
              label="Sửa hợp đồng"
              onPointerEnter={prefetch}
              onFocus={prefetch}
              onClick={() => open('edit')}
            />
          )}
          {canDelete && <RowDeleteButton label="Xoá hợp đồng" onClick={() => open('delete')} />}
        </RowActions>
      ) : (
        <div className="flex items-center gap-2">
          {canEdit && <DetailEditButton onPointerEnter={prefetch} onFocus={prefetch} onClick={() => open('edit')} />}
          {canDelete && <DetailDeleteButton onClick={() => open('delete')} />}
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Thao tác khác"
              className={cn(buttonVariants({ variant: 'outline', size: 'icon-sm' }))}
            >
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className={menuClass}>
              {others.map((item) => (
                <DropdownMenuItem key={item.key} onClick={() => open(item.key)}>
                  <item.icon className="size-4" />
                  {item.label}
                </DropdownMenuItem>
              ))}
              {others.length === 0 && <DropdownMenuItem disabled>Không có thao tác khác</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
      <Dialog
        open={action !== null}
        onOpenChange={(open) => {
          if (!open) close()
        }}
      >
        <DialogContent
          className={`max-h-[94vh] overflow-y-auto ${action === 'edit' || action === 'termination' ? 'sm:max-w-3xl' : 'sm:max-w-2xl'}`}
        >
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription>Hợp đồng và dữ liệu liên quan sẽ được kiểm tra trước khi lưu.</DialogDescription>
          </DialogHeader>
          {pending && !data && !preview && !error && (
            <div className="space-y-3" aria-busy="true">
              <div className="h-4 w-1/2 rounded bg-muted" />
              <div className="h-40 rounded-xl bg-muted" />
              <div className="h-24 rounded-xl bg-muted" />
            </div>
          )}
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          {data && (action === 'edit' || action === 'delete') && (
            <ContractEditActions
              assets={data.assetData}
              documents={{
                signedFileId: data.extras?.signedFileId ?? null,
                entries: data.extras?.depositEntries ?? [],
              }}
              facility={data.facility}
              renderCreatePerson={renderCreatePerson}
              renderCreateFee={renderCreateFee}
              contract={data.contract}
              canDelete={canDelete}
              rooms={data.rooms}
              tenants={data.tenants}
              occupants={kind === 'lease' ? data.occupants : undefined}
              people={kind === 'lease' && data.form ? data.people : undefined}
              feeData={kind === 'lease' ? data.feeData : undefined}
              extensionReference={kind === 'lease' ? data.extensionReference : undefined}
              templates={
                data.extras
                  ? {
                      contract: data.extras.contractTemplates,
                      contractId: data.extras.contractTemplateId,
                      invoice: data.extras.invoiceTemplates,
                      invoiceId: data.extras.invoiceTemplateId,
                    }
                  : undefined
              }
              mode={action}
              onCompleted={
                action === 'delete' && redirectAfterDelete ? () => router.replace(redirectAfterDelete) : close
              }
              onSaved={saved}
            />
          )}
          {data?.form && action === 'extension' && (
            <ExtensionDialog
              leaseId={id}
              endDate={data.form.endDate}
              finalInvoiceExists={data.form.finalInvoiceExists}
              monthlyRent={data.form.monthlyRent}
              depositAmount={data.form.depositAmount}
              feeData={kind === 'lease' ? data.feeData : undefined}
              defaultOpen
              onCompleted={close}
            />
          )}
          {data?.form && action === 'transfer' && (
            <RoomChangeWizard
              leaseId={id}
              currentRoomId={data.form.currentRoomId}
              freeRooms={data.form.freeRooms}
              terminationMeters={data.form.terminationMeters}
              feeData={data.feeData && 'current' in data.feeData ? data.feeData : undefined}
              assets={data.form.checkoutAssets}
              depositBalance={data.form.depositBalance}
              today={data.form.today}
              endDate={data.form.endDate}
              monthlyRent={data.form.monthlyRent}
              depositAmount={data.form.depositAmount}
              defaultOpen
              onCompleted={close}
            />
          )}
          {data?.form && action === 'termination' && (
            <TerminationWizard
              leaseId={id}
              meters={data.form.terminationMeters}
              today={data.form.today}
              assets={data.form.checkoutAssets}
              depositBalance={data.form.depositBalance}
              defaultOpen
              onCompleted={close}
            />
          )}
          {data?.form && action === 'assignment' && (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault()
                setError('')
                start(async () => {
                  const result = await createAssignmentAction(id, { effectiveDate: date, newTenantId: recipient })
                  if (!result.ok) setError(result.error)
                  else close()
                })
              }}
            >
              <p>
                Người nhận kế thừa hợp đồng; người cũ được đưa khỏi danh sách người ở. Bản hợp đồng đã ký được giữ
                nguyên.
              </p>
              <div className="grid gap-1">
                <span className="text-sm font-medium">Người nhận</span>
                <BareSelect
                  ariaLabel="Người nhận"
                  value={recipient}
                  onValueChange={setRecipient}
                  options={data.tenants
                    .filter((t) => t.id !== data.contract.tenantId)
                    .map((t) => ({ value: t.id, label: t.label }))}
                  placeholder="Chọn người nhận"
                />
              </div>
              <DateField id="assign-date" label="Ngày hiệu lực" value={date} onValueChange={setDate} />
              <Button disabled={pending} type="submit">
                Lưu phụ lục
              </Button>
            </form>
          )}
          {action === 'cancel' && (
            <div className="space-y-4">
              <p>
                Hợp đồng cọc chuyển sang đã huỷ. Tiền cọc đang giữ được ghi theo lựa chọn bên dưới; không hoàn tác được.
              </p>
              <div className="space-y-2" role="radiogroup" aria-label="Xử lý tiền cọc">
                {(
                  [
                    ['refund', 'Hoàn cọc', 'Ghi khoản hoàn cọc chờ trả lại cho khách.'],
                    ['forfeit', 'Mất cọc', 'Khách mất toàn bộ tiền cọc đang giữ.'],
                  ] as const
                ).map(([v, title, hint]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={cancelOutcome === v}
                    onClick={() => setCancelOutcome(v)}
                    className={cn(
                      'flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors',
                      cancelOutcome === v ? 'border-primary bg-primary/5' : 'border-border/70 hover:bg-muted/50',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 size-4 shrink-0 rounded-full border-2',
                        cancelOutcome === v
                          ? 'border-primary bg-primary shadow-[inset_0_0_0_2px_var(--background)]'
                          : 'border-muted-foreground/40',
                      )}
                    />
                    <span>
                      <span className="block text-sm font-medium">{title}</span>
                      <span className="block text-xs text-muted-foreground">{hint}</span>
                    </span>
                  </button>
                ))}
              </div>
              <Button
                variant="destructive"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const result = await cancelDepositContractAction(id, cancelOutcome)
                    if (!result.ok) setError(result.error)
                    else close()
                  })
                }
              >
                Xác nhận huỷ hợp đồng cọc
              </Button>
            </div>
          )}
          {preview && action === 'restore' && (
            <div className="space-y-3">
              <p>
                Khôi phục trạng thái trước lần thay đổi gần nhất. Các mục sau sẽ bị xóa vĩnh viễn hoặc đưa về trạng thái
                trước đó:
              </p>
              <ul className="max-h-64 list-disc space-y-1 overflow-y-auto pl-5">
                {preview.items.map((item) => (
                  <li key={`${item.type}-${item.id}`}>
                    {(
                      {
                        invoice: 'Hóa đơn',
                        payment: 'Thanh toán',
                        deposit: 'Tiền cọc',
                        addendum: 'Phụ lục',
                        handover: 'Bàn giao',
                        file: 'Tệp',
                        file_retention: 'Hạn lưu tệp',
                        meter_reading: 'Chỉ số',
                        adjustment: 'Điều chỉnh',
                        invoice_line: 'Dòng hóa đơn',
                        lease: 'Hợp đồng',
                      } as Record<string, string>
                    )[item.type] ?? item.type}
                    : {item.label}
                  </li>
                ))}
              </ul>
              {!preview.items.length && <p>Không có dữ liệu phát sinh cần xóa.</p>}
              {preview.blockedReason && (
                <p role="alert" className="text-destructive">
                  {preview.blockedReason}
                </p>
              )}
              <Button
                variant="destructive"
                disabled={pending || !!preview.blockedReason}
                onClick={() =>
                  start(async () => {
                    const result = preview.roomChange
                      ? await cancelRoomChangeAction(id)
                      : await restoreContractAction(kind, id, preview.token)
                    if (!result.ok) {
                      setError(result.error)
                      setPreview(null)
                    } else if (result.data.pendingFiles) {
                      setPreview(null)
                      setError(
                        `Đã khôi phục; còn ${result.data.pendingFiles} tệp chưa xóa được. Đóng cửa sổ để thử lại trên danh sách.`,
                      )
                      router.refresh()
                    } else close()
                  })
                }
              >
                Xác nhận khôi phục
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
