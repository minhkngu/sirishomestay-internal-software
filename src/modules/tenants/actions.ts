// Cổng server action của module tenants (không có 'use server' ở file cổng).

export {
  archiveTenantAction,
  createTenantAction,
  deleteTenantAction,
  deleteTenantsAction,
  getTenantForFixAction,
  updateTenantAction,
} from './server/tenants/actions'

export { decideReviewAction, mergeCustomersAction, revertMergeAction } from './server/customers/actions'
