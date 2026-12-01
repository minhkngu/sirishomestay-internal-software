import { NotFoundError } from '@/domain/access'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function assertUuid(id: string): string {
  if (!UUID_RE.test(id)) throw new NotFoundError()
  return id
}
