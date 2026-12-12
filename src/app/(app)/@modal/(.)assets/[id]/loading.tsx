import { RouteModal } from '@/components/route-modal'

export default function AssetModalLoading() {
  return (
    <RouteModal title="Chi tiết tài sản" size="xl">
      <p className="py-6 text-sm text-muted-foreground">Đang tải…</p>
    </RouteModal>
  )
}
