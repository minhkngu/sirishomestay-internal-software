import Link from 'next/link'

export type CorrectionApprover = { id: string; name: string; isAdmin: boolean; telegramLinked: boolean }

/** Cho thấy rõ ai đang duyệt được yêu cầu sửa chấm công và ai nhận được tin riêng trên Telegram. */
export function CorrectionApprovers({ approvers }: { approvers: CorrectionApprover[] }) {
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div>
        <h2 className="font-semibold">Người đang được duyệt sửa chấm công ({approvers.length})</h2>
        <p className="text-sm text-muted-foreground">
          Gồm quản trị viên và người có quyền Chấm công. Đổi quyền ở{' '}
          <Link href="/users" className="underline">
            Người dùng
          </Link>
          . Không ai tự duyệt yêu cầu của mình, trừ quản trị viên.
        </p>
      </div>
      {approvers.length ? (
        <ul className="divide-y">
          {approvers.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span>
                <span className="font-medium">{a.name}</span>
                <span className="text-muted-foreground"> · {a.isAdmin ? 'Quản trị viên' : 'Quyền Chấm công'}</span>
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                  a.telegramLinked ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'
                }`}
              >
                {a.telegramLinked ? 'Nhận tin Telegram' : 'Chưa liên kết Telegram'}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-destructive">
          Chưa có ai duyệt được. Hãy cấp quyền Chấm công cho ít nhất một người.
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        Muốn gửi thêm vào một nhóm hoặc topic: Cài đặt, Thông báo Telegram, loại “Yêu cầu sửa chấm công”.
      </p>
    </section>
  )
}
