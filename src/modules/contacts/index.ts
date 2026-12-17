// Cổng phía server của module contacts.
export {
  createContact,
  updateContact,
  archiveContact,
  deleteContact,
  getContact,
  listContacts,
  setContactLinks,
  listContactLinks,
  listLinksOfContact,
  type Contact,
  type ContactChipData,
  type ContactListItem,
  type ContactHistoryItem,
} from './server/contacts/service'
export { CONTACT_GROUPS, contactGroupLabel, type ContactGroup } from './domain/groups'
export { registerContactEntityResolver, type ContactEntityInfo } from './server/contacts/resolvers'
