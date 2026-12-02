import Link from 'next/link'
import { RequirePermission, getAccessContext } from '@/modules/platform'
import { ASSET_CONDITION, ASSET_STATUS_LABELS } from '@/domain/asset-labels'
import { db } from '@/db/client'
import { can, canDelete, canView, type AccessContext } from '@/domain/access'
import { formatDateVN, VN_TIME_ZONE } from '@/domain/dates'
import { INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import { formatVND } from '@/domain/money'
import type { IncidentStatus } from '@/domain/statuses'
import { orNotFound } from '@/lib/or-not-found'
import { listContacts } from '@/modules/contacts'
import { listFacilities, listRooms } from '@/modules/facilities'
import { incidentsForAsset } from '@/modules/leasing'
import {
  assetHistory,
  assetLocationLabel,
  getAsset,
  getAssetReplacementHistory,
  listAssetModels,
  listAssets,
} from '@/modules/assets'
import { listMaintenanceForAsset } from '@/modules/maintenance'
import { getPurchaseForAsset, listPurchases, PURCHASE_STATUS_LABELS } from '@/modules/purchasing'
import { AssetPurchaseSection } from './asset-purchase-section'

export default async function AssetPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <RequirePermission perm="assets">
      <Asset params={params} />
    </RequirePermission>
  )
}

async function placeName(ctx: AccessContext, kind: string, id: string) {
  if (kind === 'room') return assetLocationLabel(db, ctx, 'room', id)
  if (kind === 'unassigned') return `Chưa xếp ${await assetLocationLabel(db, ctx, 'facility', id)}`
  const name = await assetLocationLabel(db, ctx, 'facility', id)
  return `${kind === 'warehouse' ? 'Kho' : 'Khu chung'} ${name}`
}

async function Asset({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getAccessContext()
  const a = await orNotFound(getAsset(db, ctx, id))
  const [
    assetMoves,
    incidents,
    purchaseDetail,
    facilityPurchases,
    replacement,
    maintenanceJobs,
    facilityAssets,
    models,
    facilities,
    allRooms,
    contacts,
  ] = await Promise.all([
    assetHistory(db, ctx, id),
    canView(ctx, 'incidents') ? incidentsForAsset(db, ctx, id) : Promise.resolve([]),
    getPurchaseForAsset(db, ctx, id).catch(() => null),
    listPurchases(db, ctx, { facilityId: a.facilityId }).catch(() => []),
    getAssetReplacementHistory(db, ctx, id),
    listMaintenanceForAsset(db, ctx, id).catch(() => []),
    listAssets(db, ctx, { facilityId: a.facilityId }),
    listAssetModels(db, ctx, {}),
    listFacilities(db, ctx),
    listRooms(db, ctx, {}),
    canView(ctx, 'contacts') ? listContacts(db, ctx, {}) : Promise.resolve(null),
  ])

  const moves = await Promise.all(
    assetMoves.moves.map(async (m) => ({
      ...m,
      from: await placeName(ctx, m.fromKind, m.fromId),
      to: await placeName(ctx, m.toKind, m.toId),
    })),
  )

  const candidates = facilityAssets
    .filter(
      (x) =>
        x.id !== a.id && x.status === 'in_use' && (x.locationKind === 'warehouse' || x.locationKind === 'unassigned'),
    )
    .map((x) => ({
      id: x.id,
      code: x.code,
      name: x.name,
      brand: x.brand,
      model: x.model,
      locationKind: x.locationKind,
    }))

  const locLabel = await placeName(ctx, a.locationKind, a.locationId)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">
          {a.code} — {a.name}
        </h1>
        {(a.brand || a.model) && (
          <p className="mt-0.5 text-sm text-muted-foreground">{[a.brand, a.model].filter(Boolean).join(' · ')}</p>
        )}
      </div>

      <dl className="grid max-w-xl grid-cols-2 gap-2 text-sm">
        <dt className="text-muted-foreground">Loại</dt>
        <dd>{a.category || '—'}</dd>
        <dt className="text-muted-foreground">Hãng / Model</dt>
        <dd>{[a.brand, a.model].filter(Boolean).join(' · ') || '—'}</dd>
        <dt className="text-muted-foreground">Giá trị</dt>
        <dd className="tabular-nums">{formatVND(a.value)}</dd>
        <dt className="text-muted-foreground">Tình trạng / Trạng thái</dt>
        <dd>
          {a.condition} · {ASSET_STATUS_LABELS[a.status]}
        </dd>
        <dt className="text-muted-foreground">Vị trí hiện tại</dt>
        <dd>
          {locLabel}
          {a.locationNote ? ` (${a.locationNote})` : ''}
        </dd>
      </dl>

      <AssetPurchaseSection
        asset={{
          id: a.id,
          code: a.code,
          name: a.name,
          brand: a.brand,
          model: a.model,
          status: a.status,
          categoryId: a.categoryId,
          facilityId: a.facilityId,
          value: a.value,
        }}
        purchase={
          purchaseDetail
            ? {
                item: purchaseDetail.item,
                statusLabel: PURCHASE_STATUS_LABELS[purchaseDetail.item.status],
                events: purchaseDetail.events,
              }
            : null
        }
        replacement={{
          replacedFrom: replacement.replacedFrom
            ? {
                id: replacement.replacedFrom.id,
                code: replacement.replacedFrom.code,
                name: replacement.replacedFrom.name,
              }
            : null,
          replacedBy: replacement.replacedBy.map((r) => ({ id: r.id, code: r.code, name: r.name })),
        }}
        candidates={candidates}
        availablePurchases={facilityPurchases
          .filter((p) => p.trackingGroup !== 'stock')
          .map((p) => ({ id: p.id, code: p.code, name: p.name }))}
        models={models.map((m) => ({
          id: m.id,
          name: m.name,
          brand: m.brand,
          model: m.model,
          categoryName: m.categoryName,
          group: m.group,
          unit: m.unit,
          defaultPrice: m.defaultPrice,
        }))}
        facilities={facilities.map((f) => ({ id: f.id, name: f.name }))}
        rooms={allRooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
        contactOptions={contacts?.map((c) => ({ id: c.id, name: c.name, phone: c.phone, group: c.group })) ?? null}
        canEdit={can(ctx, 'assets', a.facilityId)}
        canDelete={canDelete(ctx, 'assets', a.facilityId)}
      />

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
                    <Link href={`/incidents/${inc.id}`} className="font-medium text-primary hover:underline">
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
                  <Link href={`/maintenance?open=${job.id}`} className="font-medium text-primary hover:underline">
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
