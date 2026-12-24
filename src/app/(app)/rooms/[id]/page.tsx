import Link from 'next/link'
import { SummaryStrip } from '@/components/list/summary-strip'
import { PopupLink } from '@/components/popup-link'
import { buttonVariants } from '@/components/ui/button'
import { db } from '@/db/client'
import { can, canViewTenantIdentity, canView } from '@/domain/access'
import { ROOM_STATUS_LABELS, type RoomStatus } from '@/domain/room-status'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { orNotFound } from '@/lib/or-not-found'
import { getAccessContext } from '@/modules/platform'
import { MaintenanceSection } from '../../maintenance-section'
import { listAmenities, listRooms } from '@/modules/facilities'
import { RoomEditForm, RoomLifecycle, RoomIncidentList } from '@/modules/facilities/ui'
import {
  getRoomDetail,
  listIncidents,
  getPendingDepositContract,
  listLeases,
  incidentAssigneeNames,
} from '@/modules/leasing'
import { listAssets } from '@/modules/assets'

/** Màu chip trạng thái giống ô phòng ở sơ đồ phòng. */
const STATUS_STYLES: Record<RoomStatus, string> = {
  vacant: 'border-border bg-muted text-muted-foreground',
  deposited: 'border-sky-200 bg-sky-50 text-sky-900',
  occupied: 'border-emerald-300 bg-emerald-50 text-emerald-900',
  ending_soon: 'border-amber-300 bg-amber-50 text-amber-900',
  occupied_with_next: 'border-emerald-300 bg-emerald-50 text-emerald-900',
}

export default async function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getAccessContext()
  const detail = await orNotFound(getRoomDetail(db, ctx, id))
  const r = detail.room
  const showContracts = canView(ctx, 'contracts', r.facilityId)
  // Các phần không phụ thuộc nhau lấy song song, không chờ nối đuôi
  const [allAmenities, facilityRooms, history, deposit, roomAssets, roomIncidents] = await Promise.all([
    can(ctx, 'rooms') ? listAmenities(db, ctx, { includeArchived: true }) : Promise.resolve([]),
    can(ctx, 'rooms') ? listRooms(db, ctx, { facilityId: r.facilityId, includeInactive: true }) : Promise.resolve([]),
    showContracts ? listLeases(db, ctx, { roomId: id }) : Promise.resolve([]),
    showContracts ? getPendingDepositContract(db, ctx, id) : Promise.resolve(null),
    canView(ctx, 'assets', r.facilityId)
      ? listAssets(db, ctx, { location: { kind: 'room', id } })
      : Promise.resolve(null),
    canView(ctx, 'incidents', r.facilityId) ? listIncidents(db, ctx, { roomId: id }) : Promise.resolve(null),
  ])
  const active = history.find((l) => l.status === 'active')
  const terms = detail.lease?.terms
  const assigneeNames = await incidentAssigneeNames(
    db,
    (roomIncidents ?? []).map((i) => i.id),
  )
  const ended = history.filter((l) => l.status === 'ended')
  const stats = [
    r.floor != null && r.floor !== '' ? { label: 'Tầng', value: String(r.floor) } : null,
    r.roomType ? { label: 'Loại phòng', value: String(r.roomType) } : null,
    r.areaM2 ? { label: 'Diện tích', value: String(r.areaM2), unit: 'm²' } : null,
    r.capacity ? { label: 'Sức chứa', value: String(r.capacity), unit: 'người' } : null,
    r.listPrice != null ? { label: 'Giá niêm yết', value: formatVND(r.listPrice), unit: '₫' } : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null)
  return (
    <div className="max-w-6xl space-y-5">
      <div className="space-y-2">
        <Link
          prefetch={false}
          href="/rooms"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          ← Danh sách phòng
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">Phòng {r.code}</h1>
            <span className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${STATUS_STYLES[detail.status]}`}>
              {ROOM_STATUS_LABELS[detail.status]}
            </span>
            {!r.isActive && (
              <span className="rounded-full border border-dashed border-border bg-muted px-3 py-0.5 text-xs font-semibold text-muted-foreground">
                Ngừng sử dụng
              </span>
            )}
          </div>
          {canView(ctx, 'incidents', r.facilityId) && (
            <Link
              prefetch={false}
              href={`/incidents/new?room=${id}`}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              Báo sự cố phòng
            </Link>
          )}
        </div>
      </div>

      {stats.length > 0 && <SummaryStrip items={stats} />}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-5">
          {showContracts && (
            <section className="overflow-hidden rounded-2xl border border-border/80 bg-card">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-5 py-3">
                <h2 className="text-sm font-semibold tracking-tight text-foreground">Hợp đồng phòng</h2>
                <div className="flex flex-wrap items-center gap-2">
                  {!deposit && (
                    <Link
                      prefetch={false}
                      href={`/contracts/new?kind=deposit&room=${id}`}
                      className={buttonVariants({ variant: 'outline', size: 'sm' })}
                    >
                      Tạo hợp đồng cọc
                    </Link>
                  )}
                  {!active && (
                    <Link
                      prefetch={false}
                      href={deposit ? `/contracts/new?deposit=${deposit.id}` : `/contracts/new?room=${id}`}
                      className={buttonVariants({ variant: 'default', size: 'sm' })}
                    >
                      Tạo hợp đồng thuê
                    </Link>
                  )}
                </div>
              </div>

              <div className="space-y-5 p-5 text-sm">
                {active && terms ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-muted-foreground">Đang thuê</p>
                        <p className="truncate text-lg font-semibold text-foreground">
                          {canViewTenantIdentity(ctx, r.facilityId) && active.tenantName
                            ? active.tenantName
                            : active.code}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                          {formatDateVN(active.startDate)} – {formatDateVN(terms.endDate)}
                        </p>
                      </div>
                      <PopupLink
                        className={buttonVariants({ variant: 'outline', size: 'sm' })}
                        href={`/contracts/${active.id}`}
                      >
                        Xem hợp đồng {active.code}
                      </PopupLink>
                    </div>
                    <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-border/70 bg-border/60 sm:grid-cols-3">
                      <div className="bg-card px-4 py-3">
                        <dt className="text-[13px] text-muted-foreground">Giá thuê</dt>
                        <dd className="mt-1 text-xl font-semibold tabular-nums">
                          {formatVND(terms.monthlyRent)}
                          <span className="ml-1 text-xs font-normal text-muted-foreground">₫/tháng</span>
                        </dd>
                      </div>
                      <div className="bg-card px-4 py-3">
                        <dt className="text-[13px] text-muted-foreground">Tiền cọc</dt>
                        <dd className="mt-1 text-xl font-semibold tabular-nums">
                          {formatVND(terms.depositAmount)}
                          <span className="ml-1 text-xs font-normal text-muted-foreground">₫</span>
                        </dd>
                      </div>
                      <div className="bg-card px-4 py-3">
                        <dt className="text-[13px] text-muted-foreground">Chu kỳ thu</dt>
                        <dd className="mt-1 text-xl font-semibold tabular-nums">
                          {terms.billingCycleMonths}
                          <span className="ml-1 text-xs font-normal text-muted-foreground">tháng</span>
                        </dd>
                      </div>
                    </dl>
                    <div>
                      <h3 className="mb-2 text-[13px] font-medium text-muted-foreground">Phí dịch vụ</h3>
                      {terms.fees.length === 0 ? (
                        <p className="text-xs text-muted-foreground">Không có phí dịch vụ riêng.</p>
                      ) : (
                        <ul className="divide-y divide-border/50 rounded-xl border border-border/70">
                          {terms.fees.map((f, i) => (
                            <li
                              key={i}
                              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 px-4 py-2"
                            >
                              <span className="font-medium text-foreground">{f.name}</span>
                              <span className="text-xs tabular-nums text-muted-foreground">
                                {formatVND(f.unitPrice)}/{f.unit}
                                {f.billing === 'monthly_fixed' ? (
                                  <>
                                    {' '}
                                    × {f.quantity} ={' '}
                                    <strong className="text-sm text-foreground">
                                      {formatVND(f.unitPrice * f.quantity)}/tháng
                                    </strong>
                                  </>
                                ) : (
                                  ' · tính theo lần phát sinh'
                                )}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {deposit ? 'Phòng đã có cọc, chưa có hợp đồng thuê.' : 'Phòng chưa có hợp đồng thuê.'}
                  </p>
                )}
                {detail.lease && (
                  <div>
                    <h3 className="mb-2 text-[13px] font-medium text-muted-foreground">Người ở</h3>
                    {detail.lease.occupants.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Chưa có</p>
                    ) : (
                      <ul className="flex flex-wrap gap-1.5">
                        {detail.lease.occupants.map((o) => (
                          <li
                            key={o.id}
                            className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-foreground"
                          >
                            {o.name}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                {deposit && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-sky-900">
                    <span className="text-sm font-medium">
                      Cọc chờ · vào ở dự kiến {formatDateVN(deposit.expectedMoveIn)}
                    </span>
                    <PopupLink
                      className="text-xs font-semibold underline-offset-2 hover:underline"
                      href={`/contracts/${deposit.id}`}
                    >
                      Xem hợp đồng cọc
                    </PopupLink>
                  </div>
                )}
                {ended.length > 0 && (
                  <div>
                    <h3 className="mb-2 text-[13px] font-medium text-muted-foreground">Lịch sử hợp đồng</h3>
                    <ul className="divide-y divide-border/50 rounded-xl border border-border/70">
                      {ended.map((l) => (
                        <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs">
                          <PopupLink className="font-semibold text-primary hover:underline" href={`/contracts/${l.id}`}>
                            {l.code}
                          </PopupLink>
                          <span className="tabular-nums text-muted-foreground">
                            {formatDateVN(l.startDate)} – {formatDateVN(l.endDate)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          )}
          {roomIncidents && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold tracking-tight text-foreground">
                Sự cố của phòng ({roomIncidents.length})
              </h2>
              <RoomIncidentList
                items={roomIncidents.map((i) => ({
                  id: i.id,
                  title: i.title,
                  status: i.status,
                  priority: i.priority,
                  cost: i.cost,
                  createdAt: i.createdAt.toISOString(),
                  assigneeName: assigneeNames.get(i.id) ?? null,
                }))}
              />
            </section>
          )}
          <MaintenanceSection ctx={ctx} facilityId={r.facilityId} roomId={id} />
        </div>

        <aside className="min-w-0 space-y-5">
          <section className="space-y-4 rounded-2xl border border-border/80 bg-card p-5">
            <h2 className="text-sm font-semibold tracking-tight text-foreground">Thông tin phòng</h2>
            <dl className="space-y-3 text-sm">
              {r.beds != null && (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">Giường</dt>
                  <dd className="font-medium tabular-nums">{r.beds}</dd>
                </div>
              )}
              <div>
                <dt className="mb-1.5 text-muted-foreground">Tiện ích</dt>
                <dd>
                  {detail.amenities.length === 0 ? (
                    <span className="text-xs text-muted-foreground">Chưa có</span>
                  ) : (
                    <ul className="flex flex-wrap gap-1.5">
                      {detail.amenities.map((a) => (
                        <li
                          key={a.id}
                          className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-foreground"
                        >
                          {a.name}
                        </li>
                      ))}
                    </ul>
                  )}
                </dd>
              </div>
              {r.note && (
                <div>
                  <dt className="mb-1 text-muted-foreground">Ghi chú</dt>
                  <dd className="whitespace-pre-wrap text-foreground">{r.note}</dd>
                </div>
              )}
            </dl>
            {can(ctx, 'rooms') && (
              <div className="space-y-3 border-t border-border/60 pt-4">
                <RoomEditForm
                  room={{
                    id: r.id,
                    code: r.code,
                    floor: r.floor,
                    roomType: r.roomType,
                    areaM2: r.areaM2,
                    beds: r.beds,
                    listPrice: r.listPrice,
                    capacity: r.capacity,
                  }}
                  amenities={allAmenities.map((a) => ({ id: a.id, name: a.name, isActive: a.isActive }))}
                  selectedIds={detail.amenities.map((a) => a.id)}
                  floors={facilityRooms.map((x) => x.floor)}
                />
                <RoomLifecycle id={r.id} code={r.code} isActive={r.isActive} />
              </div>
            )}
          </section>
          {roomAssets && (
            <section className="space-y-3 rounded-2xl border border-border/80 bg-card p-5">
              <h2 className="text-sm font-semibold tracking-tight text-foreground">
                Tài sản trong phòng ({roomAssets.length})
              </h2>
              {roomAssets.length === 0 ? (
                <p className="text-xs text-muted-foreground">Chưa có tài sản nào.</p>
              ) : (
                <ul className="divide-y divide-border/50 text-sm">
                  {roomAssets.map((a) => (
                    <li key={a.id} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
                      <span className="min-w-0">
                        <Link
                          prefetch={false}
                          className="font-semibold text-primary hover:underline"
                          href={`/assets/${a.id}`}
                        >
                          {a.code}
                        </Link>
                        <span className="block truncate text-xs text-muted-foreground">{a.name}</span>
                      </span>
                      <span className="shrink-0 inline-flex items-center whitespace-nowrap rounded-full border border-transparent bg-muted h-5.5 px-2 text-xs leading-none font-medium text-muted-foreground">
                        {a.condition}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  )
}
