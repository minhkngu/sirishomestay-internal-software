'use client'

import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { getTenantForFixAction } from '../server/tenants/actions'
import { TenantForm } from './tenant-form'

type Loaded = Parameters<typeof TenantForm>[0]['tenant']

/**
 * Sửa hồ sơ khách ngay trên form đang mở (hợp đồng, phụ lục, lượt ở...): lưu xong đóng hộp thoại, form phía sau giữ nguyên dữ liệu đã nhập.
 * Người không sửa được hồ sơ chỉ thấy lời nhắn nhờ người có quyền Khách hàng.
 */
export function FixTenantDialog({
  tenantId,
  onClose,
  onSaved,
  title = 'Bổ sung hồ sơ khách',
  description = 'Lưu xong quay lại form hợp đồng, dữ liệu đang nhập vẫn giữ nguyên.',
}: {
  tenantId: string | null
  onClose: () => void
  onSaved?: () => void
  title?: string
  description?: string
}) {
  const [loaded, setLoaded] = useState<{ id: string; tenant: Loaded } | { id: string; error: string } | null>(null)

  useEffect(() => {
    if (!tenantId) return
    let stale = false
    getTenantForFixAction(tenantId).then((r) => {
      if (stale) return
      setLoaded(
        r.ok
          ? { id: tenantId, tenant: r.data as unknown as Loaded }
          : { id: tenantId, error: 'Bạn không có quyền sửa hồ sơ này. Nhờ người quản lý Khách hàng bổ sung giúp.' },
      )
    })
    return () => {
      stale = true
    }
  }, [tenantId])

  const current = tenantId && loaded?.id === tenantId ? loaded : null
  return (
    <Dialog open={!!tenantId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {!current && <p className="text-sm text-muted-foreground">Đang tải…</p>}
        {current && 'error' in current && <p className="text-sm text-destructive">{current.error}</p>}
        {current && 'tenant' in current && (
          <TenantForm
            bare
            tenant={current.tenant}
            onSaved={() => {
              onSaved?.()
              onClose()
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
