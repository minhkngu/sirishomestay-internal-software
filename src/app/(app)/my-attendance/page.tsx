import Link from 'next/link'
import { SimpleFilteredTable } from '@/components/list/simple-filtered-table'
import { PageHeader } from '@/components/list/page-header'
import { db } from '@/db/client'
import { addMonths, todayVN, VN_TIME_ZONE } from '@/domain/dates'
import { attendanceLabel } from '@/domain/hr-labels'
import { getMyEmployee } from '@/modules/hr'
import { listMyAttendanceMonth } from '@/modules/hr-attendance'
import { getAccessContext } from '@/modules/platform'

export default async function MyAttendancePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await getAccessContext()
  const params = await searchParams
  const month = params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : todayVN().slice(0, 7)
  const employee = await getMyEmployee(db, ctx)
  const records = employee ? await listMyAttendanceMonth(db, ctx, month) : []
  const time = (value: Date | null) =>
    value
      ? new Intl.DateTimeFormat('vi-VN', { timeZone: VN_TIME_ZONE, dateStyle: 'short', timeStyle: 'short' }).format(
          value,
        )
      : '—'
  return (
    <div className="space-y-4">
      <PageHeader title="Chấm công của tôi" />
      {!employee ? (
        <p>Tài khoản chưa liên kết hồ sơ nhân sự. Vui lòng liên hệ quản lý.</p>
      ) : (
        <>
          <nav className="flex gap-4" aria-label="Chọn tháng">
            <Link href={`?month=${addMonths(`${month}-01`, -1).slice(0, 7)}`}>Tháng trước</Link>
            <strong>{month}</strong>
            <Link href={`?month=${addMonths(`${month}-01`, 1).slice(0, 7)}`}>Tháng sau</Link>
          </nav>
          {employee.group === 'housekeeping' && (
            <p className="text-sm text-muted-foreground">
              Trong thời gian làm việc, ngày không ghi nhận nghỉ được xem là ngày đi làm; bảng này hiển thị ngày nghỉ và
              các phát sinh đã ghi.
            </p>
          )}
          {records.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có ghi nhận chấm công trong tháng.</p>
          ) : (
            <SimpleFilteredTable
              columns={[
                { id: 'day', label: 'Ngày', type: 'date' },
                { id: 'kind', label: 'Nội dung' },
                { id: 'start', label: 'Giờ vào' },
                { id: 'end', label: 'Giờ ra' },
                { id: 'note', label: 'Ghi chú' },
              ]}
              rows={records.map((row) => ({
                id: row.id,
                values: {
                  day: row.day,
                  kind: attendanceLabel(row, employee.group),
                  start: time(row.actualStart),
                  end: time(row.actualEnd),
                  note: row.note || null,
                },
              }))}
            />
          )}
        </>
      )}
    </div>
  )
}
