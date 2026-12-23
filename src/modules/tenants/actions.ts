// Cổng server action của module tenants (không có 'use server' ở file cổng).

export {
  createTenantAction,
  deleteTenantAction,
  deleteTenantsAction,
  updateTenantAction,
} from './server/tenants/actions'

export { decideReviewAction, mergeCustomersAction, revertMergeAction } from './server/customers/actions'
