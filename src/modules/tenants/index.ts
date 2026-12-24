// Cổng phía server của module tenants: chỉ những gì nơi ngoài module đang dùng.
export {
  searchTenants,
  listContractTenants,
  maskTenant,
  getTenant,
  displayName,
  findDuplicateField,
  toTenantRow,
  archiveTenant,
  type Tenant,
} from './server/tenants/service'
export { findTenantOfLegacyStay, listLinkedGuestRecords, type LinkedGuestRecord } from './server/customers/history'
export { defaultHomeFacility, isTenantVisible } from './server/customers/visibility'
export { tenantSearchText } from './domain/search-text'
export { tenantInput, type TenantInput } from './server/tenants/schemas'

export { documentIdentity } from './server/tenants/mask'

export {
  searchCustomers,
  resolveCustomer,
  fillBlankCustomerFields,
  findDuplicateSuggestions,
  findOrCreateByIdentity,
  requireLinkedCustomer,
  closeReviewsForSource,
  assertTenantReadyForContract,
  CustomerPendingError,
  PENDING_VERIFICATION_MESSAGE,
  type CustomerSource,
  type CustomerPick,
  type CustomerPurpose,
  recordingContractBlocks,
  ContractReadinessError,
  type CustomerDraft,
  type ResolveCustomerResult,
} from './server/customers/service'
export {
  listReviewItems,
  countOpenReviewItems,
  decideReview,
  mergeCustomers,
  revertMerge,
  type ReviewItemView,
  type ReviewAction,
  type ReviewSubject,
  type ReviewDecisionInput,
  type RevertReport,
} from './server/customers/review'
export { resolveCustomerForImport, type ImportCustomerRef } from './server/customers/import-resolve'
export { missingForContract } from './domain/customer-identity'
export { SHARED_CUSTOMERS_KEY, isSharedCustomersEnabled } from './domain/shared-customers'
