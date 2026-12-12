import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { assertCan } from '@/domain/access'
import { VN_TIME_ZONE } from '@/domain/dates'
import { listFacilities } from '@/modules/facilities'
import { getAccessContext, listAuditLogs, listAuditUsers } from '@/modules/platform'
import { AuditTable } from '@/modules/platform/ui'
import { OptionSelect } from '@/components/option-select'

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ user?: string; entity?: string; facility?: string }>
}) {
  const sp = await searchParams
  const ctx = await getAccessContext()
  try {
    assertCan(ctx, 'audit')
  } catch {
    notFound()
  }
  const [logs, users, facilities] = await Promise.all([
    listAuditLogs(db, ctx, {
      userId: sp.user || undefined,
      entity: sp.entity || undefined,
      facilityId: sp.facility || undefined,
      all: true,
    }),
    listAuditUsers(db, ctx),
    listFacilities(db, ctx),
  ])
  const name = new Map(users.map((u) => [u.id, u.fullName]))
  const entities = [...new Set(logs.map((l) => l.entity))].sort()
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Nhật ký thao tác</h1>
      <form className="flex flex-wrap items-center gap-2" method="get">
        <OptionSelect
          name="facility"
          ariaLabel="Toà"
          className="w-48"
          defaultValue={sp.facility ?? ''}
          options={[{ value: '', label: 'Mọi toà' }, ...facilities.map((f) => ({ value: f.id, label: f.name }))]}
        />
        <OptionSelect
          name="user"
          ariaLabel="Người thao tác"
          className="w-48"
          defaultValue={sp.user ?? ''}
          options={[{ value: '', label: 'Mọi người' }, ...users.map((u) => ({ value: u.id, label: u.fullName }))]}
        />
        <OptionSelect
          name="entity"
          ariaLabel="Đối tượng"
          className="w-48"
          defaultValue={sp.entity ?? ''}
          options={[
            { value: '', label: 'Mọi đối tượng' },
            ...[...new Set([...entities, sp.entity].filter(Boolean) as string[])].map((e) => ({ value: e, label: e })),
          ]}
        />
        <button
          className="h-9 rounded-lg border border-input bg-card px-3.5 text-[13px] font-medium hover:bg-muted/60"
          type="submit"
        >
          Lọc
        </button>
      </form>
      <AuditTable
        rows={logs.map((l) => ({
          id: l.id,
          time: l.createdAt.toLocaleString('vi-VN', { timeZone: VN_TIME_ZONE }),
          day: new Intl.DateTimeFormat('en-CA', {
            timeZone: VN_TIME_ZONE,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(l.createdAt),
          actor: l.userId ? (name.get(l.userId) ?? l.userId.slice(0, 8)) : '',
          action: l.summary || l.action,
          entity: l.entity,
        }))}
      />
    </div>
  )
}
