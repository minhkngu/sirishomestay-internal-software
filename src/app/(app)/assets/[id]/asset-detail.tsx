import Link from 'next/link'
import { db } from '@/db/client'
import { canView } from '@/domain/access'
import { ASSET_CONDITION, getAssetUnifiedState } from '@/domain/asset-labels'
import { formatDateVN, VN_TIME_ZONE } from '@/domain/dates'
import { INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import { formatVND } from '@/domain/money'
import type { IncidentStatus } from '@/domain/statuses'
import { orNotFound } from '@/lib/or-not-found'
import { assetHistory, getAsset, getAssetReplacementHistory } from '@/modules/assets'
import { listFacilities, listRooms } from '@/modules/facilities'
import { incidentsForAsset } from '@/modules/leasing'
import { listMaintenanceForAsset } from '@/modules/maintenance'
import { getAccessContext } from '@/modules/platform'
import { getPurchaseForAsset, PURCHASE_STATUS_LABELS } from '@/modules/purchasing'
import { PurchaseTimeline } from '@/modules/purchasing/ui'

/** Nội dung chi tiết tài sản (chỉ xem), dùng chung cho trang đầy đủ và popup RouteModal. */
export async function AssetDetail({ id, embedded = false }: { id: string; embedded?: boolean }) {
  const ctx = await getAccessContext()
  const a = await orNotFound(getAsset(db, ctx, id))
  const [assetMoves, incidents, purchaseDetail, replacement, maintenanceJobs, facilities, allRooms] = await Promise.all(
    [
      assetHistory(db, ctx, id),
      canView(ctx, 'incidents') ? incidentsForAsset(db, ctx, id) : Promise.resolve([]),
      canView(ctx, 'purchasing') ? getPurchaseForAsset(db, ctx, id).catch(() => null) : Promise.resolve(null),
      getAssetReplacementHistory(db, ctx, id),
      listMaintenanceForAsset(db, ctx, id).catch(() => []),
      listFacilities(db, ctx),
      listRooms(db, ctx, {}),
    ],
  )

  const facNames = new Map(facilities.map((f) => [f.id, f.name]))
  const roomLabels = new Map(allRooms.map((r) => [r.id, `Phòng ${r.code}`]))
  const placeName = (kind: string, locId: string) => {
    if (kind === 'room') return roomLabels.get(locId) ?? locId
    const fName = facNames.get(locId) ?? locId
    if (kind === 'unassigned') return `Chưa xếp ${fName}`
    return `${kind === 'warehouse' ? 'Kho' : 'Khu chung'} ${fName}`
  }

  const moves = assetMoves.moves.map((m) => ({
    ...m,
    from: placeName(m.fromKind, m.fromId),
    to: placeName(m.toKind, m.toId),
  }))

  const locLabel = placeName(a.locationKind, a.locationId)

  return (
    <div className="space-y-5">
      {!embedded && (
        <div>
          <h1 className="text-xl font-semibold">
            {a.code} — {a.name}
          </h1>
          {(a.brand || a.model) && (
            <p className="mt-0.5 text-sm text-muted-foreground">{[a.brand, a.model].filter(Boolean).join(' · ')}</p>
          )}
        </div>
      )}

      {embedded && (
        <div className="border-b border-border/60 pb-3">
          <div className="text-base font-semibold text-foreground">
            {a.code} — {a.name}
          </div>
          {(a.brand || a.model) && (
            <p className="mt-0.5 text-sm text-muted-foreground">{[a.brand, a.model].filter(Boolean).join(' · ')}</p>
          )}
        </div>
      )}

      <dl className="grid max-w-xl grid-cols-2 gap-2 text-sm">
        <dt className="text-muted-foreground">Loại</dt>
        <dd>{a.category || '—'}</dd>
        <dt className="text-muted-foreground">Hãng / Model</dt>
        <dd>{[a.brand, a.model].filter(Boolean).join(' · ') || '—'}</dd>
        <dt className="text-muted-foreground">Giá trị</dt>
        <dd className="tabular-nums">{formatVND(a.value)}</dd>
        <dt className="text-muted-foreground">Trạng thái</dt>
        <dd>{getAssetUnifiedState(a.condition, a.status)}</dd>
        <dt className="text-muted-foreground">Vị trí hiện tại</dt>
        <dd>
          {locLabel}
          {a.locationNote ? ` (${a.locationNote})` : ''}
        </dd>
        {a.note && (
          <>
            <dt className="text-muted-foreground">Ghi chú</dt>
            <dd className="whitespace-pre-wrap">{a.note}</dd>
          </>
        )}
      </dl>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="space-y-3 rounded-2xl border border-border/70 bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-medium">Nguồn gốc lô mua</h2>
              {purchaseDetail && (
                <span className="inline-flex items-center whitespace-nowrap rounded-full border border-border/70 bg-muted/60 h-5.5 px-2 text-xs leading-none font-medium">
                  {purchaseDetail.item.code} · {PURCHASE_STATUS_LABELS[purchaseDetail.item.status]}
                </span>
              )}
            </div>
            {purchaseDetail && (
              <Link
                prefetch={false}
                href={`/purchasing?open=${purchaseDetail.item.id}`}
                className="text-xs font-medium text-primary hover:underline"
              >
                Xem lô mua
              </Link>
            )}
          </div>
          {purchaseDetail ? (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                <span>
                  <span className="text-muted-foreground">Số lượng cả lô: </span>
                  <span className="font-medium tabular-nums">
                    {purchaseDetail.item.quantity} {purchaseDetail.item.unit}
                  </span>
                </span>
                <span>
                  <span className="text-muted-foreground">Đã chi / Dự kiến: </span>
                  <span className="font-medium tabular-nums">
                    {formatVND(purchaseDetail.item.summary.spent)} / {formatVND(purchaseDetail.item.expectedPrice)}
                  </span>
                </span>
                {purchaseDetail.item.receivedOn && (
                  <span>
                    <span className="text-muted-foreground">Ngày nhập kho: </span>
                    <span className="font-medium">{formatDateVN(purchaseDetail.item.receivedOn)}</span>
                  </span>
                )}
                {purchaseDetail.item.contacts.length > 0 && (
                  <span>
                    <span className="text-muted-foreground">Nhà cung cấp: </span>
                    <span className="font-medium">{purchaseDetail.item.contacts.map((c) => c.name).join(', ')}</span>
                  </span>
                )}
              </div>
              <PurchaseTimeline events={purchaseDetail.events} canEdit={false} onEdit={() => {}} onDelete={() => {}} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {a.purchaseId && !canView(ctx, 'purchasing')
                ? 'Tài sản thuộc một lô mua hàng. Bạn không có quyền xem lô mua hàng.'
                : 'Tài sản có sẵn (không thuộc lô mua hàng).'}
            </p>
          )}
        </section>

        <section className="space-y-3 rounded-2xl border border-border/70 bg-card p-4">
          <h2 className="font-medium">Lịch sử thay thế</h2>
          <div className="space-y-2 text-sm">
            {replacement.replacedFrom && (
              <p>
                <span className="text-muted-foreground">Thay thế cho máy cũ: </span>
                <Link
                  prefetch={false}
                  href={`/assets/${replacement.replacedFrom.id}`}
                  className="font-medium text-primary hover:underline"
                >
                  {replacement.replacedFrom.code} — {replacement.replacedFrom.name}
                </Link>
              </p>
            )}
            {replacement.replacedBy.length > 0 && (
              <div>
                <span className="text-muted-foreground">Đã được thay thế bởi: </span>
                <ul className="mt-1 space-y-1">
                  {replacement.replacedBy.map((r) => (
                    <li key={r.id}>
                      <Link
                        prefetch={false}
                        href={`/assets/${r.id}`}
                        className="font-medium text-primary hover:underline"
                      >
                        {r.code} — {r.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!replacement.replacedFrom && replacement.replacedBy.length === 0 && (
              <p className="text-muted-foreground">Chưa có lịch sử thay thế.</p>
            )}
          </div>
        </section>
      </div>

      <section className="space-y-2 rounded-2xl border border-border/70 bg-card p-4">
        <h2 className="font-medium">Lịch sử sửa chữa (Sự cố)</h2>
        {incidents.length === 0 ? (
          <p className="text-sm text-muted-foreground">Chưa có sự cố nào gắn với tài sản này.</p>
        ) : (
          <ul className="divide-y divide-border/50 text-sm">
            {incidents.map((inc) => {
              const handlers = [inc.assigneeName, ...inc.contacts.map((c) => c.name)].filter(Boolean).join(', ')
              return (
                <li
                  key={inc.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <Link
                      prefetch={false}
                      href={`/incidents/${inc.id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {inc.title}
                    </Link>
                    <span className="ml-2 text-xs text-muted-foreground">
                      {formatDateVN(inc.createdAt.toISOString().slice(0, 10))}
                      {handlers ? ` · ${handlers}` : ''}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {INCIDENT_STATUS_LABELS[inc.status as IncidentStatus] ?? inc.status}
                    {inc.cost != null ? ` · ${formatVND(inc.cost)}` : ''}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {maintenanceJobs.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-border/70 bg-card p-4">
          <h2 className="font-medium">Bảo trì định kỳ</h2>
          <div className="space-y-3">
            {maintenanceJobs.map((job) => (
              <div key={job.id} className="space-y-1.5 border-b border-border/50 pb-3 last:border-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <Link
                    prefetch={false}
                    href={`/maintenance?open=${job.id}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {job.name}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    Hạn kế tiếp: {formatDateVN(job.nextDueOn)}
                    {job.lastDoneOn ? ` · Gần nhất: ${formatDateVN(job.lastDoneOn)}` : ''}
                  </span>
                </div>
                {job.logs.length > 0 && (
                  <ul className="space-y-1 pl-3 text-xs text-muted-foreground">
                    {job.logs.slice(0, 5).map((l) => (
                      <li key={l.id}>
                        {formatDateVN(l.doneOn)} —{' '}
                        {[
                          l.doneByName ?? l.contacts.map((c) => c.name).join(', '),
                          l.cost != null ? formatVND(l.cost) : null,
                          l.note || null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Đã thực hiện'}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {assetMoves.handovers.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-border/70 bg-card p-4">
          <h2 className="font-medium">Bàn giao phòng</h2>
          <ul className="space-y-1 text-sm">
            {assetMoves.handovers.map((h, i) => (
              <li key={i}>
                {formatDateVN(h.date)} — {h.kind === 'check_in' ? 'Check-in' : 'Check-out'}:{' '}
                {h.missing ? ASSET_CONDITION.missing : h.damaged ? ASSET_CONDITION.damaged : h.condition}
                {h.penalty ? ` (phạt ${formatVND(h.penalty)})` : ''}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2 rounded-2xl border border-border/70 bg-card p-4">
        <h2 className="font-medium">Lịch sử di chuyển</h2>
        <ul className="space-y-1 text-sm">
          {moves.map((m) => (
            <li key={m.id}>
              {m.movedAt.toLocaleString('vi-VN', { timeZone: VN_TIME_ZONE })} — {m.from} → {m.to}
              {m.reason ? ` (${m.reason})` : ''}
            </li>
          ))}
          {moves.length === 0 && <li className="text-muted-foreground">Chưa có lần chuyển nào.</li>}
        </ul>
      </section>
    </div>
  )
}
