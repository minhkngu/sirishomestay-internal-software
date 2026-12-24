'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { FileArrowUpIcon as FileUp } from '@phosphor-icons/react/ssr'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { MonthField } from '@/components/month-field'
import { formatDateVN, todayVN } from '@/domain/dates'
import { attendanceImportTemplateAction, previewAttendanceImportAction, runAttendanceImportAction } from '../actions'
import type { AttendanceImportIssue, AttendanceImportRow } from '../domain/attendance-import'
import type { AttendanceImportItem } from '../server/attendance/import'

type Preview = { rows: AttendanceImportRow[]; preview: AttendanceImportItem[]; issues: AttendanceImportIssue[] }
type Outcome<T> = { ok: true; data: T } | { ok: false; error: string }

/** Lỗi ngoài ActionResult (mạng, file quá lớn) vẫn phải hiện thông báo tiếng Việt. */
async function safely<T>(fn: () => Promise<Outcome<T>>): Promise<Outcome<T>> {
  try {
    return await fn()
  } catch {
    return { ok: false, error: 'Không xử lý được yêu cầu (file có thể quá lớn hoặc mất kết nối)' }
  }
}

const ACTION_LABEL = { create: 'Thêm mới', update: 'Ghi đè giờ', error: 'Lỗi' } as const
const ACTION_STYLE = {
  create: 'bg-emerald-100 text-emerald-900',
  update: 'bg-amber-100 text-amber-900',
  error: 'bg-rose-100 text-rose-900',
} as const

/** Nhập công thực tế từ Excel: tải mẫu → chọn file → xem trước từng dòng → xác nhận mới ghi vào dữ liệu. */
export function AttendanceImportDialog() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(() => todayVN().slice(0, 7))
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [data, setData] = useState<Preview | null>(null)
  const [done, setDone] = useState<AttendanceImportItem[] | null>(null)

  const reset = () => {
    setError(null)
    setData(null)
    setDone(null)
  }
  const close = (next: boolean) => {
    setOpen(next)
    if (!next) {
      if (done) router.refresh()
      reset()
    }
  }

  function downloadTemplate() {
    start(async () => {
      const result = await safely(() => attendanceImportTemplateAction(month))
      if (!result.ok) return setError(result.error)
      const bytes = Uint8Array.from(atob(result.data.base64), (c) => c.charCodeAt(0))
      const url = URL.createObjectURL(
        new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      )
      const link = document.createElement('a')
      link.href = url
      link.download = result.data.name
      link.click()
      URL.revokeObjectURL(url)
    })
  }

  function upload(file: File | undefined) {
    if (!file) return
    reset()
    const form = new FormData()
    form.set('file', file)
    start(async () => {
      const result = await safely(() => previewAttendanceImportAction(form))
      if (!result.ok) return setError(result.error)
      setData(result.data)
    })
  }

  function confirm() {
    if (!data) return
    start(async () => {
      const result = await safely(() => runAttendanceImportAction(data.rows))
      if (!result.ok) return setError(result.error)
      setDone(result.data)
    })
  }

  const counts = (items: AttendanceImportItem[]) => ({
    create: items.filter((i) => i.action === 'create').length,
    update: items.filter((i) => i.action === 'update').length,
    error: items.filter((i) => i.action === 'error').length,
  })
  const preview = data ? counts(data.preview) : null
  const importable = preview ? preview.create + preview.update : 0
  const result = done ? counts(done) : null

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <FileUp /> Nhập từ Excel
      </Button>
      <FormDialog
        open={open}
        onOpenChange={close}
        size="lg"
        title="Nhập chấm công từ Excel"
        description="Chỉ ghi giờ vào – ra thực tế cho nhân viên CSKH. Bạn xem trước và xác nhận rồi dữ liệu mới được ghi."
      >
        <div className="space-y-4">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          {!data && !done && (
            <div className="space-y-3">
              <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                <li>
                  Chọn tháng rồi tải file mẫu: đã điền sẵn nhân viên và ngày, bạn chỉ điền giờ vào, giờ ra. Dòng để
                  trống giờ sẽ bị bỏ qua.
                </li>
                <li>Giờ ra nhỏ hơn giờ vào được hiểu là ca qua ngày.</li>
                <li>
                  Ngày chưa có ca vẫn nhập được và hiện cảnh báo (không tạo ca, chưa tính công). Dòng đã có chấm công sẽ
                  được ghi đè giờ.
                </li>
              </ol>
              <div className="flex flex-wrap items-center gap-2">
                <MonthField
                  ariaLabel="Tháng của file mẫu"
                  value={month}
                  onValueChange={(value) => setMonth(value || todayVN().slice(0, 7))}
                  clearable={false}
                  align="start"
                />
                <Button variant="outline" disabled={pending} onClick={downloadTemplate}>
                  Tải file mẫu
                </Button>
                <Input
                  type="file"
                  accept=".xlsx"
                  aria-label="Chọn file Excel chấm công"
                  className="w-full sm:w-72"
                  disabled={pending}
                  onChange={(e) => upload(e.target.files?.[0])}
                />
              </div>
              <p className="text-xs text-muted-foreground">Tối đa 5MB, 2.000 dòng. Dòng đầu tiên là tiêu đề cột.</p>
            </div>
          )}

          {data && preview && !done && (
            <div className="space-y-3">
              <p className="text-sm">
                <strong>{data.preview.length + data.issues.length}</strong> dòng trong file:{' '}
                <span className="text-emerald-700">{preview.create} thêm mới</span>,{' '}
                <span className="text-amber-700">{preview.update} ghi đè giờ</span>,{' '}
                <span className="text-rose-700">{preview.error + data.issues.length} lỗi</span>. Dòng lỗi sẽ bị bỏ qua.
              </p>
              <div className="max-h-[50vh] overflow-auto rounded-xl border border-border/80">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Dòng</TableHead>
                      <TableHead>Nhân viên</TableHead>
                      <TableHead>Ngày</TableHead>
                      <TableHead>Giờ vào – ra</TableHead>
                      <TableHead>Kết quả</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="tabular-nums">
                    {data.issues.map((issue) => (
                      <TableRow key={`issue-${issue.row}`}>
                        <TableCell>{issue.row}</TableCell>
                        <TableCell colSpan={3} className="text-muted-foreground">
                          —
                        </TableCell>
                        <TableCell>
                          <span
                            className={`inline-flex items-center whitespace-nowrap rounded-full border border-transparent h-5.5 px-2 text-xs leading-none font-medium ${ACTION_STYLE.error}`}
                          >
                            Lỗi
                          </span>
                          <span className="ml-2 text-xs text-destructive">{issue.message}</span>
                        </TableCell>
                      </TableRow>
                    ))}
                    {data.preview.map((item) => (
                      <TableRow key={item.row}>
                        <TableCell>{item.row}</TableCell>
                        <TableCell className="font-medium">{item.employee}</TableCell>
                        <TableCell>{formatDateVN(item.day)}</TableCell>
                        <TableCell>
                          {item.start} – {item.end}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`inline-flex items-center whitespace-nowrap rounded-full border border-transparent h-5.5 px-2 text-xs leading-none font-medium ${ACTION_STYLE[item.action]}`}
                          >
                            {ACTION_LABEL[item.action]}
                          </span>
                          {item.message && <span className="ml-2 text-xs text-destructive">{item.message}</span>}
                          {item.warning && <span className="ml-2 text-xs text-amber-600">{item.warning}</span>}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" disabled={pending} onClick={reset}>
                  Chọn file khác
                </Button>
                <Button disabled={pending || importable === 0} onClick={confirm}>
                  Xác nhận nhập {importable} dòng
                </Button>
              </div>
            </div>
          )}

          {done && result && (
            <div className="space-y-3">
              <p className="text-sm">
                Đã nhập <strong>{result.create + result.update}</strong> dòng ({result.create} thêm mới, {result.update}{' '}
                ghi đè giờ).
                {result.error > 0 && <span className="text-destructive"> {result.error} dòng bị bỏ qua.</span>}
              </p>
              {done
                .filter((item) => item.action === 'error')
                .map((item) => (
                  <p key={item.row} className="text-xs text-destructive">
                    Dòng {item.row}: {item.message}
                  </p>
                ))}
              <div className="flex justify-end">
                <Button onClick={() => close(false)}>Đóng</Button>
              </div>
            </div>
          )}
        </div>
      </FormDialog>
    </>
  )
}
