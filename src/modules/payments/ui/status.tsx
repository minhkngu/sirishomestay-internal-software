import { StatusChip, type StatusTone } from '@/components/status-chip'
import { REQUEST_STATUS_LABELS, type RequestStatus } from '../domain/payment-request'

const TONES: Record<RequestStatus, StatusTone> = {
  pending: 'warn',
  returned: 'danger',
  approved: 'warn',
  paid: 'ok',
}

export function RequestStatusChip({ status }: { status: RequestStatus }) {
  return <StatusChip tone={TONES[status]}>{REQUEST_STATUS_LABELS[status]}</StatusChip>
}
