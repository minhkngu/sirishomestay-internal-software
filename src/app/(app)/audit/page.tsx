import { notFound } from 'next/navigation'
import { CardLabels } from '@/components/table-cards'
import { db } from '@/db/client'
import { assertCan } from '@/domain/access'
import { VN_TIME_ZONE } from '@/domain/dates'
import { listFacilities } from '@/modules/facilities'
import { getAccessContext, listAuditLogs, listAuditUsers, listTelegramDeliveries } from '@/modules/platform'
import { AuditTable } from '@/modules/platform/ui'
import { OptionSelect } from '@/components/option-select'
import { TELEGRAM_EVENT_META, type TelegramNotificationEventType } from '@/lib/telegram/notifications'

const telegramEventLabel = (code: string) => TELEGRAM_EVENT_META[code as TelegramNotificationEventType]?.label ?? code

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ user?: string; entity?: string; facility?: string; code?: string; failed?: string }>
}) {
  const sp = await searchParams
  const ctx = await getAccessContext()
  try {
    assertCan(ctx, 'audit')
  } catch {
    notFound()
  }
  const [logs, users, facilities, deliveries] = await Promise.all([
    listAuditLogs(db, ctx, {
      userId: sp.user || undefined,
      entity: sp.entity || undefined,
      facilityId: sp.facility || undefined,
      code: sp.code || undefined,
      all: true,
    }),
    listAuditUsers(db, ctx),
    listFacilities(db, ctx),
    listTelegramDeliveries(db, ctx, {
      facilityId: sp.facility || undefined,
      code: sp.code || undefined,
      failedOnly: sp.failed === '1',
    }),
  ])
  const name = new Map(users.map((u) => [u.id, u.fullName]))
  const entities = [...new Set(logs.map((l) => l.entity))].sort()
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Nhật ký thao tác</h1>
      {/* Điện thoại: bộ lọc gấp lại để thấy nhật ký ngay, mở sẵn khi đang lọc. */}
      <input
        type="checkbox"
        id="audit-filters"
        className="peer sr-only md:hidden"
        defaultChecked={Boolean(sp.facility || sp.user || sp.entity || sp.code || sp.failed)}
      />
      <label
        htmlFor="audit-filters"
        className="flex h-10 cursor-pointer items-center justify-center rounded-lg border border-input bg-card text-sm font-medium peer-focus-visible:ring-2 peer-focus-visible:ring-ring/50 md:hidden"
      >
        Lọc theo toà, người, mã
      </label>
      <form
        className="flex flex-wrap items-center gap-2 max-md:hidden max-md:grid-cols-2 max-md:peer-checked:grid max-md:[&>*]:w-full"
        method="get"
      >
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
        <input
          name="code"
          aria-label="Mã thao tác hoặc mã bản ghi"
          placeholder="Mã thao tác hoặc mã bản ghi"
          defaultValue={sp.code ?? ''}
          className="h-9 w-56 rounded-lg border border-input bg-card px-3 text-[13px] max-md:col-span-2"
        />
        <label className="flex h-9 items-center gap-2 text-[13px]">
          <input type="checkbox" name="failed" value="1" defaultChecked={sp.failed === '1'} />
          Chỉ lần gửi lỗi
        </label>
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
          operation: l.operationId?.slice(0, 8) ?? '',
          action: l.summary || l.action,
          entity: l.entity,
        }))}
      />
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Lần gửi Telegram</h2>
        {deliveries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Không có lần gửi nào khớp.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
            <table data-cards className="w-full text-[13px]">
              <thead className="border-b border-border/70 text-left">
                <tr>
                  {['Thời gian', 'Sự kiện', 'Kết quả', 'Mã thao tác', 'Mã lần gửi'].map((label) => (
                    <th key={label} className="px-3.5 py-2.5 font-medium text-muted-foreground">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {deliveries.map((d) => (
                  <tr key={d.id}>
                    <td data-m="aside" className="px-3.5 py-2.5 whitespace-nowrap tabular-nums">
                      {d.createdAt.toLocaleString('vi-VN', { timeZone: VN_TIME_ZONE })}
                    </td>
                    <td data-m="title" className="px-3.5 py-2.5">
                      {telegramEventLabel(d.eventType)}
                    </td>
                    <td data-m="line" className={`px-3.5 py-2.5 ${d.error ? 'text-destructive' : ''}`}>
                      Gửi được {d.sent}/{d.attempted}
                      {d.error && ` · ${d.error}`}
                    </td>
                    <td data-m="meta" className="px-3.5 py-2.5 font-mono">
                      {d.operationId?.slice(0, 8)}
                    </td>
                    <td data-m="meta" className="px-3.5 py-2.5 font-mono text-muted-foreground">
                      {d.id.slice(0, 8)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <CardLabels />
          </div>
        )}
      </section>
    </div>
  )
}
