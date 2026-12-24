import { notFound } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeftIcon as ArrowLeft,
  ArrowRightIcon as ArrowRight,
  FileTextIcon as FileText,
  HouseIcon as Home,
} from '@phosphor-icons/react/ssr'
import { PopupLink } from '@/components/popup-link'
import { db } from '@/db/client'
import { can, canDelete, facilityKey, ForbiddenError, NotFoundError } from '@/domain/access'
import { formatContact } from '@/domain/contact-channel'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { formatPhoneDisplay } from '@/domain/phone'
import { TENANT_KIND_LABELS } from '@/domain/tenant-kind'
import { orNotFound } from '@/lib/or-not-found'
import { cn } from '@/lib/utils'
import { listLeases, listWalletView } from '@/modules/leasing'
import { WalletPanel } from '@/modules/leasing/ui'
import { getAccessContext, listFiles } from '@/modules/platform'
import { AttachmentPhotos } from '@/modules/platform/ui'
import { HOUSEKEEPING_STATUS_LABELS, listCustomerCleaningVisits, listGuestCredits } from '@/modules/short-term'
import { getTenant, listLinkedGuestRecords } from '@/modules/tenants'
import {
  TENANT_DOC_KIND_LABELS,
  TenantArchiveButton,
  TenantDeleteButton,
  TenantDocuments,
  TenantEditButton,
} from '@/modules/tenants/ui'

function InfoItem({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-xs font-medium text-foreground">{value || '—'}</dd>
    </div>
  )
}

export default async function TenantDetail({ id, embedded = false }: { id: string; embedded?: boolean }) {
  const ctx = await getAccessContext()
  const tenant = await orNotFound(
    getTenant(db, ctx, id).catch((e) => {
      if (e instanceof ForbiddenError) notFound()
      throw e
    }),
  )
  const [docs, contracts, wallet, linked, cleanings] = await Promise.all([
    listFiles(db, ctx, 'tenant_document', id),
    listLeases(db, ctx, { tenantId: id }),
    // Không có quyền thu tiền thì không hiện khối ví
    listWalletView(db, ctx, id).catch((e) => {
      if (e instanceof ForbiddenError) return null
      throw e
    }),
    listLinkedGuestRecords(db, ctx, id),
    listCustomerCleaningVisits(db, ctx, id),
  ])
  // Tiền dư quỹ tiền mặt của khách: chỉ hiện khi người xem có quyền xem Quỹ tiền mặt
  const stayIdSet = new Set(linked.map((s) => s.stayId))
  const shortCredits = await listGuestCredits(db, ctx)
    // Khoản mới ghi theo mã khách; khoản cũ chưa có mã thì suy từ dòng danh bạ đã nối.
    .then((all) =>
      all.filter((c) => c.tenantId === id || (c.tenantId === null && c.stayId !== null && stayIdSet.has(c.stayId))),
    )
    .catch((e) => {
      if (e instanceof ForbiddenError) return null
      throw e
    })
  // Ảnh giấy tờ lưu từ danh bạ khách ngắn hạn cũ (kể cả dấu nhập cảnh): chỉ xem, theo quyền Khách hàng của người xem
  const legacyDocs = (
    await Promise.all(
      linked.map(async (record) => {
        try {
          const f = await listFiles(db, ctx, 'short_term_guest_document', record.guestId)
          return f.length > 0 ? { record, files: f } : null
        } catch (e) {
          if (e instanceof ForbiddenError || e instanceof NotFoundError) return null
          throw e
        }
      }),
    )
  ).filter((x) => x !== null)

  const displayName = tenant.fullName || tenant.companyName || 'Khách hàng'
  return (
    <div className={cn('space-y-5', !embedded && 'max-w-5xl')}>
      <div className="space-y-3">
        {!embedded && (
          <Link
            prefetch={false}
            href="/tenants"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            <span>Danh sách khách thuê</span>
          </Link>
        )}

        {/* Hero Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border/80 bg-card p-5">
          <div className="flex items-center gap-3.5">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-base font-bold text-primary">
              {displayName.charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-foreground">{displayName}</h1>
                <span className="inline-flex items-center whitespace-nowrap rounded-full border border-border/80 bg-muted/60 h-5.5 px-2 text-xs leading-none font-medium text-muted-foreground">
                  {TENANT_KIND_LABELS[tenant.kind]}
                </span>
                {tenant.profileStatus === 'needs_info' && (
                  <span className="inline-flex items-center whitespace-nowrap rounded-full border border-amber-200/80 bg-amber-50 h-5.5 px-2 text-xs leading-none font-medium text-amber-700">
                    Cần bổ sung
                  </span>
                )}
                {tenant.archivedAt && (
                  <span className="inline-flex items-center whitespace-nowrap rounded-full border border-border/80 bg-muted h-5.5 px-2 text-xs leading-none font-medium text-muted-foreground">
                    Đã lưu trữ
                  </span>
                )}
                {tenant.nationality && (
                  <span className="inline-flex items-center whitespace-nowrap rounded-full border border-border/80 bg-muted/40 h-5.5 px-2 text-xs leading-none font-medium text-muted-foreground">
                    {tenant.nationality}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {tenant.phone && (
                  <span>
                    SĐT: <strong className="font-medium text-foreground">{formatPhoneDisplay(tenant.phone)}</strong>
                  </span>
                )}
                {formatContact(tenant.contactChannel, tenant.contactHandle) && (
                  <span>{formatContact(tenant.contactChannel, tenant.contactHandle)}</span>
                )}
                {tenant.email && <span>Email: {tenant.email}</span>}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <TenantEditButton tenant={tenant as never} />
            {can(ctx, 'tenants', facilityKey(tenant.homeFacilityId)) && (
              <TenantArchiveButton id={id} name={displayName} archived={!!tenant.archivedAt} />
            )}
            <TenantDeleteButton id={id} name={displayName} />
          </div>
        </div>
      </div>

      {/* Read-only Info Card */}
      <section className="space-y-3 rounded-2xl border border-border/80 bg-card p-5">
        <h2 className="text-sm font-semibold tracking-tight text-foreground">Thông tin chi tiết</h2>
        {tenant.kind === 'foreign' && (
          <dl className="grid gap-4 sm:grid-cols-3">
            <InfoItem label="Họ tên" value={tenant.fullName} />
            <InfoItem label="Quốc tịch" value={tenant.nationality} />
            <InfoItem label="Ngày sinh" value={tenant.dateOfBirth ? formatDateVN(tenant.dateOfBirth) : null} />
            <InfoItem label="Số passport" value={tenant.passportNumber} />
            <InfoItem
              label="Hết hạn passport"
              value={tenant.passportExpiry ? formatDateVN(tenant.passportExpiry) : null}
            />
            <InfoItem label="Loại visa" value={tenant.visaType} />
            <InfoItem
              label="Hết hạn visa"
              value={tenant.isVisaFree ? 'Miễn thị thực' : tenant.visaExpiry ? formatDateVN(tenant.visaExpiry) : null}
            />
            <InfoItem label="Số điện thoại" value={formatPhoneDisplay(tenant.phone)} />
            <InfoItem label="Email" value={tenant.email} />
          </dl>
        )}
        {tenant.kind === 'vietnamese' && (
          <dl className="grid gap-4 sm:grid-cols-3">
            <InfoItem label="Họ tên" value={tenant.fullName} />
            <InfoItem label="Số CCCD" value={tenant.idNumber} />
            <InfoItem label="Ngày cấp" value={tenant.idIssueDate ? formatDateVN(tenant.idIssueDate) : null} />
            <InfoItem label="Nơi cấp" value={tenant.idIssuePlace} />
            <InfoItem label="Ngày sinh" value={tenant.dateOfBirth ? formatDateVN(tenant.dateOfBirth) : null} />
            <InfoItem label="Số điện thoại" value={formatPhoneDisplay(tenant.phone)} />
            <InfoItem label="Email" value={tenant.email} />
            <div className="sm:col-span-2">
              <InfoItem label="Địa chỉ thường trú" value={tenant.permanentAddress} />
            </div>
          </dl>
        )}
        {tenant.kind === 'company' && (
          <dl className="grid gap-4 sm:grid-cols-3">
            <InfoItem label="Tên công ty" value={tenant.companyName} />
            <InfoItem label="Mã số thuế" value={tenant.taxCode} />
            <InfoItem label="Người đại diện" value={tenant.representative} />
            <InfoItem label="Người liên hệ" value={tenant.contactPerson} />
            <InfoItem label="Số điện thoại" value={formatPhoneDisplay(tenant.phone)} />
            <InfoItem label="Email" value={tenant.email} />
            <div className="sm:col-span-3">
              <InfoItem label="Địa chỉ" value={tenant.companyAddress} />
            </div>
          </dl>
        )}
        {formatContact(tenant.contactChannel, tenant.contactHandle) && (
          <InfoItem label="Liên hệ khác" value={formatContact(tenant.contactChannel, tenant.contactHandle)} />
        )}
        {tenant.note && (
          <div className="border-t border-border/60 pt-3">
            <InfoItem label="Ghi chú" value={tenant.note} />
          </div>
        )}
      </section>

      {/* Hai khoản tiền dư tách bạch: ví hợp đồng và tiền dư quỹ tiền mặt */}
      {(wallet || shortCredits) && (
        <div className="grid gap-5 lg:grid-cols-2">
          {wallet && <WalletPanel balance={wallet.balance} entries={wallet.entries} />}
          {shortCredits && (
            <section className="space-y-3 rounded-2xl border border-border/80 bg-card p-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold tracking-tight text-foreground">Tiền dư quỹ tiền mặt</h2>
                  <p className="text-xs text-muted-foreground">
                    Tiền khách chuyển khoản dư hoặc tiền thối còn giữ cho khách này.
                  </p>
                </div>
                <p className="text-right">
                  <span className="block text-xs font-medium text-muted-foreground">Còn lại</span>
                  <span className="text-lg font-bold tabular-nums text-foreground">
                    {formatVND(shortCredits.reduce((sum, c) => sum + c.remainingAmount, 0))} đ
                  </span>
                </p>
              </div>
              {shortCredits.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border/80 p-4 text-center text-sm text-muted-foreground">
                  Chưa có khoản tiền dư nào
                </p>
              ) : (
                <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/70 text-sm">
                  {shortCredits.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <span>
                        {formatDateVN(c.occurredOn)}
                        <span className="ml-2 text-xs text-muted-foreground">
                          {c.source === 'cash_change' ? 'Tiền thối' : 'Chuyển khoản dư'}
                          {c.facilityName ? ` · ${c.facilityName}` : ''}
                        </span>
                      </span>
                      <span className="tabular-nums">
                        <span className="font-semibold">{formatVND(c.remainingAmount)} đ</span>
                        <span className="ml-1 text-xs text-muted-foreground">/ {formatVND(c.originalAmount)} đ</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}

      {cleanings.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-border/80 bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold tracking-tight text-foreground">Lịch dọn phòng liên quan</h2>
            <Link
              prefetch={false}
              href={`/housekeeping?month=${cleanings[0].scheduledDate.slice(0, 7)}`}
              className="text-xs font-medium text-primary hover:underline underline-offset-2"
            >
              Mở lịch dọn phòng
            </Link>
          </div>
          <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/70 text-sm">
            {cleanings.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span>
                  {formatDateVN(v.scheduledDate)}
                  <span className="ml-2 text-xs text-muted-foreground">
                    Phòng {v.roomCode} · {v.facilityName}
                  </span>
                </span>
                <span className="text-xs font-medium">{HOUSEKEEPING_STATUS_LABELS[v.status]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Contracts Section */}
      <section className="space-y-3 rounded-2xl border border-border/80 bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-foreground">Hợp đồng thuê</h2>
            <p className="text-xs text-muted-foreground">Các hợp đồng cọc và hợp đồng thuê phòng của khách hàng này</p>
          </div>
          <div className="flex items-center gap-2">
            {/* Không tải trước: router Next 16.4 tải trước link này xong thì bấm lại tải cả trang, mất popup */}
            <PopupLink
              href={`/contracts/new?kind=deposit&tenant=${id}`}
              prefetch={false}
              className="text-xs font-medium text-primary hover:underline underline-offset-2"
            >
              + Tạo hợp đồng cọc
            </PopupLink>
            <span className="text-muted-foreground/40">·</span>
            <PopupLink
              href={`/contracts/new?tenant=${id}`}
              prefetch={false}
              className="text-xs font-medium text-primary hover:underline underline-offset-2"
            >
              + Tạo hợp đồng thuê
            </PopupLink>
          </div>
        </div>

        {contracts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/80 p-8 text-center">
            <FileText className="mx-auto size-8 text-muted-foreground/50" />
            <p className="mt-2 text-sm font-medium text-foreground">Chưa có hợp đồng nào</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Tạo hợp đồng cọc hoặc hợp đồng thuê đầu tiên cho khách hàng
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/70 bg-card">
            {contracts.map((c) => {
              const isActive = c.status === 'active'
              return (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-3.5 transition-colors hover:bg-muted/40"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Home className="size-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <PopupLink
                          href={`/contracts/${c.id}`}
                          className="text-sm font-semibold text-foreground transition-colors hover:text-primary hover:underline underline-offset-2"
                        >
                          {c.code}
                        </PopupLink>
                        <span className="inline-flex items-center whitespace-nowrap rounded-full border border-border/80 bg-muted/60 h-5.5 px-2 text-xs leading-none font-medium text-foreground">
                          Phòng {c.roomCode}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Mã hợp đồng: <span className="font-mono text-xs">{c.id.slice(0, 8)}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        'inline-flex items-center whitespace-nowrap rounded-full border border-transparent h-5.5 px-2 text-xs leading-none font-medium',
                        isActive
                          ? 'border border-emerald-200/80 bg-emerald-50 text-emerald-700'
                          : 'border border-border/80 bg-muted/60 text-muted-foreground',
                      )}
                    >
                      {isActive ? 'Đang hiệu lực' : 'Đã kết thúc'}
                    </span>
                    <PopupLink
                      href={`/contracts/${c.id}`}
                      className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <ArrowRight className="size-4" />
                    </PopupLink>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Documents */}
      <div className="rounded-2xl border border-border/80 bg-card p-5">
        <TenantDocuments
          canDelete={canDelete(ctx, 'tenants', facilityKey(tenant.homeFacilityId))}
          tenantId={id}
          docs={docs.map((d) => ({ id: d.id, name: d.name }))}
        />
        {legacyDocs.length > 0 && (
          <div className="mt-5 space-y-3 border-t border-border/60 pt-4">
            <h2 className="text-lg font-medium">Giấy tờ lưu từ danh bạ khách ngắn hạn cũ</h2>
            {legacyDocs.map(({ record, files }) => (
              <div key={record.guestId} className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">
                  {record.facilityName ?? 'Chưa gắn cơ sở'}
                  {record.checkInDate ? ` · ${formatDateVN(record.checkInDate)}` : ''}
                </p>
                <AttachmentPhotos
                  readOnly
                  photos={files.map((f) => ({
                    id: f.id,
                    name: TENANT_DOC_KIND_LABELS[(f.meta as { docKind?: string } | null)?.docKind ?? ''] ?? f.name,
                  }))}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
