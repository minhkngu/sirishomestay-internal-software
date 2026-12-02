import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { NotFoundError } from '@/domain/errors'
import { getDepositContract, getLease } from '@/modules/leasing'
import { getAccessContext } from '@/modules/platform'
import { DepositContractDetail } from './deposit-contract-detail'
import { LeaseContractDetail } from './lease-contract-detail'

export default async function ContractDetail({ id }: { id: string }) {
  const ctx = await getAccessContext()
  let lease: Awaited<ReturnType<typeof getLease>> | null = null
  try {
    lease = await getLease(db, ctx, id)
  } catch (e) {
    if (!(e instanceof NotFoundError)) throw e
  }
  if (lease) return <LeaseContractDetail lease={lease} ctx={ctx} />
  let deposit: Awaited<ReturnType<typeof getDepositContract>>
  try {
    deposit = await getDepositContract(db, ctx, id)
  } catch (e) {
    if (e instanceof NotFoundError) notFound()
    throw e
  }
  return <DepositContractDetail deposit={deposit} ctx={ctx} />
}
