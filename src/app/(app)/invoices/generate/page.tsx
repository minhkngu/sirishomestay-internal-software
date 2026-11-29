import { notFound } from 'next/navigation'
import { assertCan } from '@/domain/access'
import { getAccessContext } from '@/modules/platform'
import { GenerateInvoices } from './generate-invoices'

export default async function GenerateInvoicesPage() {
  const ctx = await getAccessContext()
  try {
    assertCan(ctx, 'invoices')
  } catch {
    notFound()
  }
  return <GenerateInvoices />
}
