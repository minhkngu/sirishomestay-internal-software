import Link from 'next/link'

export type CorrectionApprover = { id: string; name: string; isAdmin: boolean; telegramLinked: boolean }

/** Cho thấy rõ ai đang duyệt được yêu cầu sửa chấm công và ai nhận được tin riêng trên Telegram. */
export function CorrectionApprovers({ approvers }: { approvers: CorrectionApprover[] }) {
  return (
    <section className="rounded-xl border bg-card p-4">
      <h2 className="font-semibold">Người duyệt sửa chấm công ({approvers.length})</h2>
      <p className="mt-0.5 text-sm text-muted-foreground">
        Quản trị viên và người có quyền Chấm công (đổi ở{' '}
        <Link href="/users" className="underline">
          Người dùng
        </Link>
        ). Tin gửi thẳng từng người qua Telegram; chưa liên kết thì duyệt ở Lịch &amp; chấm công.
      </p>
      {approvers.length ? (
        // div thay vì ul.divide-y: danh sách đó bị script chung gắn thêm nút ⋯.
        <div className="mt-3 flex flex-wrap gap-2">
          {approvers.map((a) => (
            <span
              key={a.id}
              className="inline-flex items-center gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-sm"
            >
              <span className="font-medium">{a.name}</span>
              <span className="text-xs text-muted-foreground">{a.isAdmin ? 'Quản trị' : 'Chấm công'}</span>
              <span
                className={`inline-flex items-center gap-1 text-xs ${a.telegramLinked ? 'text-primary' : 'text-muted-foreground'}`}
              >
                <span
                  className={`size-1.5 rounded-full ${a.telegramLinked ? 'bg-primary' : 'bg-muted-foreground/40'}`}
                />
                {a.telegramLinked ? 'Telegram' : 'Chưa liên kết'}
              </span>
            </span>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-sm text-destructive">
          Chưa có ai duyệt được. Hãy cấp quyền Chấm công cho ít nhất một người.
        </p>
      )}
    </section>
  )
}
