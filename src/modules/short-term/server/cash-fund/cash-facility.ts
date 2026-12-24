import { seesAllFacilities, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'

/**
 * Cơ sở của khoản tiền không nêu cơ sở. Khoản Chung (không cơ sở) chỉ người có phạm vi tất cả cơ sở ghi được;
 * người chỉ làm một cơ sở thì khoản vào cơ sở đó; nhiều cơ sở mà không phải tất cả thì phải chọn.
 */
export function cashFacilityOf(ctx: AccessContext, chosen: string | null): string | null {
  if (chosen || seesAllFacilities(ctx)) return chosen
  if (ctx.facilityIds.size === 1) return [...ctx.facilityIds][0]!
  throw new ValidationError('Chọn cơ sở / toà', { facilityId: 'Chọn cơ sở / toà' })
}
