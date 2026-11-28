import { notFound } from 'next/navigation'
import { assertCan } from '@/domain/access'
import { getAccessContext } from '@/modules/platform'
import { NewStay } from '../new-stay'

export default async function NewShortTermGuestPage() {
  const ctx = await getAccessContext()
  try {
    assertCan(ctx, 'short_term_guests')
  } catch {
    notFound()
  }
  return <NewStay />
}
