import Link from 'next/link'
import { ArrowLeftIcon as ArrowLeft } from '@phosphor-icons/react/ssr'
import { canDelete, type AccessContext, can } from '@/domain/access'
import { getDepositContract } from '@/modules/leasing'
import { DepositLedger, ExportMenu, SignStatus } from '@/modules/leasing/ui'
import { buttonVariants } from '@/components/ui/button'
import { db } from '@/db/client'
import { depositBalance } from '@/domain/deposit'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { isUsableTemplate, listTemplates } from '@/modules/documents'
import { ContractActions } from './contract-actions'
import { cn } from '@/lib/utils'
import { SignChip, Stat, StatusChip } from '@/components/contract-ui'
import { Panel } from './contract-detail-shared'

export async function DepositContractDetail({
  deposit,
  ctx,
}: {
  deposit: Awaited<ReturnType<typeof getDepositContract>>
  ctx: AccessContext
}) {
  const templates = (await listTemplates(db, ctx, 'deposit_contract')).filter(isUsableTemplate)
  const statusLabels: Record<string, string> = {
    pending: 'Chờ chuyển hợp đồng',
    converted: 'Đã chuyển hợp đồng',
    cancelled: 'Đã huỷ',
  }
  const collected = depositBalance(deposit.entries)

  return (
    <div className="space-y-5">
      <Link
        prefetch={false}
        href="/contracts"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        <span>Danh sách hợp đồng</span>
      </Link>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card">
        <div className="flex flex-wrap items-start justify-between gap-4 p-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-[-0.02em] text-foreground">
                Hợp đồng cọc · phòng {deposit.roomCode}
              </h1>
              <StatusChip
                tone={
                  deposit.status === 'converted' ? 'positive' : deposit.status === 'cancelled' ? 'neutral' : 'warning'
                }
              >
                {statusLabels[deposit.status] || deposit.status}
              </StatusChip>
              <SignChip status={deposit.signStatus} />
            </div>
            <p className="mt-2 text-sm text-foreground">
              {deposit.tenantName}
              <span className="text-muted-foreground"> · Vào ở dự kiến {formatDateVN(deposit.expectedMoveIn)}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ContractActions
              id={deposit.id}
              kind="deposit"
              active={false}
              canWrite={can(ctx, 'contracts', deposit.facilityId)}
              canDelete={canDelete(ctx, 'contracts', deposit.facilityId)}
              redirectAfterDelete="/contracts"
              canCancelDeposit={deposit.status === 'pending'}
              presentation="detail"
            />
            {/* Thẻ <a> (tải trang đầy đủ) có chủ ý: popup tạo mở đè lên trang cọc này không chuyển được sang hợp đồng thuê vừa tạo (invoices.spec). */}
            {deposit.status === 'pending' && (
              <a
                href={`/contracts/new?deposit=${deposit.id}`}
                className={cn(buttonVariants({ size: 'sm' }), 'w-full sm:w-auto')}
              >
                Chuyển thành hợp đồng thuê
              </a>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-px border-t border-border/60 bg-border/50 lg:grid-cols-5">
          <div className="bg-card">
            <Stat label="Tiền cọc giữ chỗ" value={formatVND(deposit.depositAmount)} lead />
          </div>
          <div className="bg-card">
            <Stat label="Tiền cọc thoả thuận" value={formatVND(deposit.agreedDeposit ?? deposit.depositAmount)} />
          </div>
          <div className="bg-card">
            <Stat label="Đã thu cọc" value={formatVND(collected)} />
          </div>
          <div className="bg-card">
            <Stat label="Giá thuê thoả thuận" value={formatVND(deposit.agreedRent)} unit="/ tháng" />
          </div>
          <div className="bg-card">
            <Stat label="Vào ở dự kiến" value={formatDateVN(deposit.expectedMoveIn)} />
          </div>
        </div>
      </section>

      <h2 className="text-base font-semibold text-foreground">Tổng quan</h2>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <Panel title="Tài liệu & chữ ký">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">Xuất từ mẫu hợp đồng cọc</p>
                <ExportMenu
                  bare
                  kind="deposit"
                  id={deposit.id}
                  templates={templates.map((t) => ({ id: t.id, name: t.name, isDefault: t.isDefault }))}
                />
              </div>
              <div className="border-t border-border/60 pt-4">
                <SignStatus
                  kind="deposit"
                  id={deposit.id}
                  status={deposit.signStatus as 'draft'}
                  signedFileId={deposit.signedFileId}
                />
              </div>
            </div>
          </Panel>

          {deposit.agreedFees && deposit.agreedFees.length > 0 && (
            <Panel title="Các phí thoả thuận" count={`${deposit.agreedFees.length} khoản`}>
              <ul className="divide-y divide-border/60 text-[13px]">
                {deposit.agreedFees.map((f, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <span className="font-medium text-foreground">
                      {f.name} <span className="font-normal text-muted-foreground">· {f.unit}</span>
                    </span>
                    <span className="font-medium tabular-nums text-foreground">{formatVND(f.unitPrice)}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <Panel title="Sổ cọc" count={deposit.entries.length > 0 ? `${deposit.entries.length} dòng` : undefined}>
            <DepositLedger entries={deposit.entries} canEdit={false} leaseId={deposit.id} />
          </Panel>
        </div>

        <aside className="space-y-5">
          <Panel title="Thông tin">
            <dl className="space-y-2.5 text-[13px]">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground">Bên thuê</dt>
                <dd className="text-right font-medium text-foreground">{deposit.tenantName}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground">Phòng</dt>
                <dd className="text-right font-medium text-foreground">{deposit.roomCode}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground">Vào ở dự kiến</dt>
                <dd className="text-right tabular-nums text-foreground">{formatDateVN(deposit.expectedMoveIn)}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground">Trạng thái</dt>
                <dd className="text-right">
                  <StatusChip
                    tone={
                      deposit.status === 'converted'
                        ? 'positive'
                        : deposit.status === 'cancelled'
                          ? 'neutral'
                          : 'warning'
                    }
                  >
                    {statusLabels[deposit.status] || deposit.status}
                  </StatusChip>
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground">Chữ ký</dt>
                <dd className="text-right">
                  <SignChip status={deposit.signStatus} />
                </dd>
              </div>
            </dl>
          </Panel>
        </aside>
      </div>
    </div>
  )
}
