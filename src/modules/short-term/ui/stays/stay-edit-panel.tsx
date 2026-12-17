'use client'

import { useRouter } from 'next/navigation'
import { useInRouteModal } from '@/components/route-modal-context'
import { StayEditForm } from './stay-edit-form'
import type { StayDetailData } from './stay-detail-types'

/** Form sửa hồ sơ ở route riêng: trong popup thì lưu hoặc huỷ xong quay lại danh sách, trang đầy đủ thì về hồ sơ. */
export function StayEditPanel({ detail }: { detail: StayDetailData }) {
  const router = useRouter()
  const inModal = useInRouteModal()
  const leave = () => {
    if (inModal) router.back()
    else router.push(`/short-term-guests/${detail.stay.id}`)
  }
  return <StayEditForm detail={detail} onDone={leave} onCancel={leave} />
}
