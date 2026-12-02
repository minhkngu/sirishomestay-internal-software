import { RouteModal } from '@/components/route-modal'

// Hiện popup ngay khi bấm Sửa, trong lúc hồ sơ đang tải
export default function LoadingStayEditModal() {
  return (
    <RouteModal title="Sửa hồ sơ khách" size="md">
      <div className="space-y-3 py-2" aria-busy="true">
        <div className="h-9 rounded-lg bg-muted" />
        <div className="h-9 rounded-lg bg-muted" />
        <div className="h-24 rounded-xl bg-muted/70" />
      </div>
    </RouteModal>
  )
}
