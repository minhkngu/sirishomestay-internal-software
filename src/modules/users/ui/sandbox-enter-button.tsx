'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { startSandbox } from '../server/sandbox/actions'

/** Tab "Xem thử quyền": vào xem thử ngay như một tài khoản mặc định; đổi người, chỉnh quyền ở thanh xem thử trên cùng. */
export function SandboxEnterButton({ targetUserId, className }: { targetUserId: string; className?: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={busy}
      className={className}
      onClick={async () => {
        setBusy(true)
        const r = await startSandbox({ targetUserId })
        setBusy(false)
        if (!r.ok) return toast.error(r.error)
        router.refresh()
      }}
    >
      Xem thử quyền
    </button>
  )
}
