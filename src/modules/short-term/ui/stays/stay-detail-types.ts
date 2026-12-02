import type { ContactChannel, GuestIdType, HousekeepingStatus, StayStatus } from '../../domain/constants'

export type StayDetailData = {
  stay: {
    id: string
    facilityId: string | null
    facilityName: string | null
    roomId: string | null
    roomCode: string | null
    checkInDate: string | null
    checkOutDate: string | null
    status: StayStatus
    contactChannel: ContactChannel
    contactHandle: string
    note: string
  }
  guests: {
    id: string
    isPrimary: boolean
    fullName: string
    nationality: string
    phone: string
    email: string
    idType: GuestIdType
    idNumber: string
    isVisaFree: boolean
    visaExpiry: string | null
    note: string
    files: { id: string; name: string; meta: unknown }[]
  }[]
  tasks: {
    id: string
    roomCode: string
    scheduledDate: string
    source: string
    status: HousekeepingStatus
    assignedName: string | null
    note: string
  }[]
}

export const DOC_KIND_LABELS: Record<string, string> = {
  id_front: 'Passport / CCCD',
  entry_stamp: 'Dấu nhập cảnh',
  visa: 'Visa',
}
