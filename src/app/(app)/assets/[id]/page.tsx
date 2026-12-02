import { RequirePermission, getAccessContext } from '@/modules/platform'
import { ASSET_CONDITION } from '@/domain/asset-labels'
import { db } from '@/db/client'
import { canDelete, canView, type AccessContext } from '@/domain/access'
import { formatDateVN, VN_TIME_ZONE } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { orNotFound } from '@/lib/or-not-found'
import { listContacts } from '@/modules/contacts'
import { listFacilities, listRooms } from '@/modules/facilities'
import { incidentsForAsset } from '@/modules/leasing'
import { assetHistory, assetLocationLabel, getAsset } from '@/modules/assets'
import { getPurchaseDetail, PURCHASE_STATUS_LABELS } from '@/modules/purchasing'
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
  const name = await assetLocationLabel(db, ctx, 'facility', id)
  return `${kind === 'warehouse' ? 'Kho' : kind === 'unassigned' ? 'Chưa xếp' : 'Khu chung'} ${name}`
}

async function Asset({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getAccessContext()
  const a = await orNotFound(getAsset(db, ctx, id))
  const [assetMoves, incidents, purchaseDetail, facilities, allRooms, contacts] = await Promise.all([
    assetHistory(db, ctx, id),
    incidentsForAsset(db, id),
    getPurchaseDetail(db, ctx, id).catch(() => null),
    listFacilities(db, ctx),
    listRooms(db, ctx, {}),
    canView(ctx, 'contacts') ? listContacts(db, ctx, {}) : Promise.resolve(null),
  ])
  const history = { ...assetMoves, incidents }
  const moves = await Promise.all(
    history.moves.map(async (m) => ({
      ...m,
      from: await placeName(ctx, m.fromKind, m.fromId),
      to: await placeName(ctx, m.toKind, m.toId),
    })),
  )
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">
        {a.code} — {a.name}
      </h1>
      <dl className="grid max-w-md grid-cols-2 gap-2 text-sm">
        <dt className="text-muted-foreground">Loại</dt>
        <dd>{a.category}</dd>
        <dt className="text-muted-foreground">Giá trị</dt>
        <dd>{formatVND(a.value)}</dd>
        <dt className="text-muted-foreground">Tình trạng</dt>
        <dd>{a.condition}</dd>
        <dt className="text-muted-foreground">Vị trí hiện tại</dt>
        <dd>{await placeName(ctx, a.locationKind, a.locationId)}</dd>
      </dl>
      <AssetPurchaseSection
        asset={{
          id: a.id,
          code: a.code,
          name: a.name,
          category: a.category,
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
        facilities={facilities.map((f) => ({ id: f.id, name: f.name }))}
        rooms={allRooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
        contactOptions={contacts?.map((c) => ({ id: c.id, name: c.name, phone: c.phone, group: c.group })) ?? null}
        canDelete={canDelete(ctx, 'assets', a.facilityId)}
      />
      {history.handovers.length > 0 && (
        <>
          <h2 className="font-medium">Bàn giao</h2>
          <ul className="space-y-1 text-sm">
            {history.handovers.map((h, i) => (
              <li key={i}>
                {formatDateVN(h.date)} — {h.kind === 'check_in' ? 'Check-in' : 'Check-out'}:{' '}
                {h.missing ? ASSET_CONDITION.missing : h.damaged ? ASSET_CONDITION.damaged : h.condition}
                {h.penalty ? ` (phạt ${formatVND(h.penalty)})` : ''}
              </li>
            ))}
          </ul>
        </>
      )}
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
    </div>
  )
}
