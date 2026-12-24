import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { canDelete, assertCanView, can } from '@/domain/access'
import { addDays, todayVN } from '@/domain/dates'
import { listContacts } from '@/modules/contacts'
import { ContactList } from '@/modules/contacts/ui'
import { listFacilities } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'

export default async function ContactsPage() {
  const ctx = await getAccessContext()
  try {
    assertCanView(ctx, 'contacts')
  } catch {
    notFound()
  }
  const [items, facilities] = await Promise.all([
    listContacts(db, ctx, { includeArchived: true }),
    listFacilities(db, ctx),
  ])
  const since = addDays(todayVN(), -30)
  return (
    <ContactList
      canEdit={can(ctx, 'contacts')}
      items={items.map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        phone2: c.phone2,
        group: c.group,
        note: c.note,
        bankName: c.bankName,
        bankAccount: c.bankAccount,
        bankAccountName: c.bankAccountName,
        facilityId: c.facilityId,
        isActive: c.isActive,
        lastLinkOn: c.lastLinkOn,
        linkCount: c.linkCount,
      }))}
      facilities={facilities.map((f) => ({ id: f.id, name: f.name }))}
      canDelete={canDelete(ctx, 'contacts')}
      recentCount={items.filter((c) => c.lastLinkOn && c.lastLinkOn >= since).length}
    />
  )
}
