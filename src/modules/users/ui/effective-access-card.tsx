import { summarizeAccess, type AccessSummaryInput } from '../domain/permission-matrix'

/** Thẻ "Quyền đang có hiệu lực": bốn dòng bằng lời, tính từ đúng những gì đang chọn trên form. */
export function EffectiveAccessCard(props: AccessSummaryInput) {
  return (
    <section aria-label="Quyền đang có hiệu lực" className="rounded-xl border border-primary/30 bg-primary/5 p-3">
      <h3 className="text-sm font-semibold">Quyền đang có hiệu lực</h3>
      <dl className="mt-1.5 grid gap-x-3 gap-y-1 text-[13px] sm:grid-cols-[9rem_1fr]">
        {summarizeAccess(props).map((line) => (
          <div key={line.label} className="contents">
            <dt className="text-muted-foreground">{line.label}</dt>
            <dd className="min-w-0">{line.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
