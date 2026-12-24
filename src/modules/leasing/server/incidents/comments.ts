import { and, asc, desc, eq, inArray, isNotNull, isNull, ne } from 'drizzle-orm'
import { z } from 'zod'
import { files, incidentComments, incidentThreadReads, incidents, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, assertCanView, can, canView, facilityScope, type AccessContext } from '@/domain/access'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import { INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import { roleIn, type Members } from '@/domain/members'
import type { IncidentStatus } from '@/domain/statuses'
import { incidentMemberCondition, membersOf } from './members'
import { hasIncidentViewGrant } from './view-grants'

export const COMMENT_MAX_LENGTH = 2000
const MAX_MENTIONS = 10
const MAX_PHOTOS = 6
const MAX_REFS = 5

const postSchema = z.object({
  body: z.string().trim().max(COMMENT_MAX_LENGTH, `Tối đa ${COMMENT_MAX_LENGTH} ký tự`).default(''),
  mentionIds: z.array(z.uuid()).max(MAX_MENTIONS).default([]),
  photoIds: z.array(z.uuid()).max(MAX_PHOTOS, `Tối đa ${MAX_PHOTOS} ảnh mỗi tin`).default([]),
  incidentRefIds: z.array(z.uuid()).max(MAX_REFS, `Gắn tối đa ${MAX_REFS} sự cố cũ mỗi tin`).default([]),
})
const editSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Nhập nội dung trao đổi')
    .max(COMMENT_MAX_LENGTH, `Tối đa ${COMMENT_MAX_LENGTH} ký tự`),
})

export type IncidentComment = {
  id: string
  /** 'status' là dòng hệ thống ghi lúc đổi trạng thái. */
  kind: 'message' | 'status'
  authorId: string
  authorName: string
  body: string
  mentions: { id: string; name: string }[]
  photos: { id: string; name: string }[]
  /** Sự cố cũ được gắn để tham khảo (chỉ những sự cố người xem được). */
  refs: { id: string; title: string; status: string }[]
  createdAt: string
  editedAt: string | null
  /** Tin của chính người đang xem. */
  mine: boolean
  canEdit: boolean
  canDelete: boolean
}

export type IncidentMentionable = { id: string; name: string }
export type IncidentRefOption = { id: string; title: string; status: string; createdAt: string }

type Reader = Pick<DB, 'select'>

/** Sự cố người dùng có tên trong đó; không có tên thì coi như không tồn tại. */
async function loadIncident(db: Reader, ctx: AccessContext, id: string) {
  const [row] = await db
    .select({ id: incidents.id, facilityId: incidents.facilityId })
    .from(incidents)
    .where(eq(incidents.id, id))
  if (!row) throw new NotFoundError()
  const members = await membersOf(db, id)
  return { ...row, members, role: roleIn(members, ctx.userId) }
}

/** Kiểm quyền cơ sở trước, rồi tới việc có tên trong sự cố. */
async function loadForMember(db: Reader, ctx: AccessContext, id: string, view = false) {
  const inc = await loadIncident(db, ctx, id)
  if (view && (await hasIncidentViewGrant(db, ctx, id))) return inc
  ;(view ? assertCanView : assertCan)(ctx, 'incidents', inc.facilityId)
  if (!inc.role) throw new NotFoundError()
  return inc
}

/** Người có thể được nhắc tên: người thực hiện và người theo dõi đang hoạt động. */
async function mentionableFor(db: Reader, members: Members): Promise<IncidentMentionable[]> {
  const ids = [...members.assignee, ...members.follower]
  if (ids.length === 0) return []
  const rows = await db
    .select({ id: userProfiles.id, name: userProfiles.fullName })
    .from(userProfiles)
    .where(and(inArray(userProfiles.id, ids), eq(userProfiles.isActive, true)))
  return rows.sort((x, y) => x.name.localeCompare(y.name, 'vi'))
}

export async function listIncidentMentionable(
  db: DB,
  ctx: AccessContext,
  incidentId: string,
): Promise<IncidentMentionable[]> {
  const inc = await loadForMember(db, ctx, incidentId)
  return (await mentionableFor(db, inc.members)).filter((u) => u.id !== ctx.userId)
}

/** Sự cố người dùng mở được, theo id; sự cố khác bị bỏ. */
async function viewableIncidents(db: Reader, ctx: AccessContext, ids: string[]) {
  if (ids.length === 0) return []
  const rows = await db
    .select({ id: incidents.id, title: incidents.title, status: incidents.status, facilityId: incidents.facilityId })
    .from(incidents)
    .where(and(inArray(incidents.id, ids), incidentMemberCondition(ctx.userId)))
  return rows.filter((r) => canView(ctx, 'incidents', r.facilityId))
}

/** Sự cố cũ có thể gắn vào tin: những sự cố người dùng mở được, mới nhất trước, trừ chính sự cố này. */
export async function listIncidentRefOptions(
  db: DB,
  ctx: AccessContext,
  incidentId: string,
): Promise<IncidentRefOption[]> {
  await loadForMember(db, ctx, incidentId)
  const scope = facilityScope(ctx)
  if (scope !== 'all' && scope.length === 0) return []
  const rows = await db
    .select({ id: incidents.id, title: incidents.title, status: incidents.status, createdAt: incidents.createdAt })
    .from(incidents)
    .where(
      and(
        ne(incidents.id, incidentId),
        scope === 'all' ? undefined : inArray(incidents.facilityId, scope),
        incidentMemberCondition(ctx.userId),
      ),
    )
    .orderBy(desc(incidents.createdAt))
    .limit(300)
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))
}

/** Ảnh sự cố còn tồn tại trong số id đưa vào (ảnh đã xoá hoặc của sự cố khác bị bỏ). */
async function incidentPhotos(db: Reader, incidentId: string, ids: string[]) {
  if (ids.length === 0) return []
  return db
    .select({ id: files.id, name: files.name })
    .from(files)
    .where(
      and(
        inArray(files.id, ids),
        eq(files.ownerType, 'incident_photo'),
        eq(files.ownerId, incidentId),
        isNotNull(files.confirmedAt),
        isNull(files.deletionRequestedAt),
      ),
    )
}

/**
 * Thread trao đổi của sự cố, cũ trước mới sau. Ai xem được sự cố thì xem được thread.
 * Mở thread là đã đọc: ghi mốc đọc của người xem để nhắc việc không báo lại tin cũ.
 */
export async function listIncidentComments(db: DB, ctx: AccessContext, incidentId: string): Promise<IncidentComment[]> {
  const inc = await loadForMember(db, ctx, incidentId, true)
  const rows = await db
    .select()
    .from(incidentComments)
    .where(eq(incidentComments.incidentId, incidentId))
    .orderBy(asc(incidentComments.createdAt))
  await db
    .insert(incidentThreadReads)
    .values({ incidentId, userId: ctx.userId })
    .onConflictDoUpdate({
      target: [incidentThreadReads.incidentId, incidentThreadReads.userId],
      set: { readAt: new Date() },
    })
  if (rows.length === 0) return []
  const userIds = [...new Set(rows.flatMap((r) => [r.authorId, ...r.mentionIds]))]
  const names = new Map(
    (
      await db
        .select({ id: userProfiles.id, name: userProfiles.fullName })
        .from(userProfiles)
        .where(inArray(userProfiles.id, userIds))
    ).map((u) => [u.id, u.name]),
  )
  const photos = new Map(
    (await incidentPhotos(db, incidentId, [...new Set(rows.flatMap((r) => r.photoIds))])).map((p) => [p.id, p]),
  )
  const refs = new Map(
    (await viewableIncidents(db, ctx, [...new Set(rows.flatMap((r) => r.incidentRefIds))])).map((i) => [i.id, i]),
  )
  const canWrite = can(ctx, 'incidents', inc.facilityId)
  return rows.map((r) => {
    const mine = r.authorId === ctx.userId
    const isMessage = r.kind === 'message'
    return {
      id: r.id,
      kind: r.kind,
      authorId: r.authorId,
      authorName: names.get(r.authorId) ?? 'Người dùng đã xoá',
      body: r.body,
      mentions: r.mentionIds.map((id) => ({ id, name: names.get(id) ?? '' })).filter((m) => m.name),
      photos: r.photoIds.flatMap((id) => (photos.has(id) ? [{ id, name: photos.get(id)!.name }] : [])),
      refs: r.incidentRefIds.flatMap((id) => {
        const ref = refs.get(id)
        return ref ? [{ id, title: ref.title, status: ref.status }] : []
      }),
      createdAt: r.createdAt.toISOString(),
      editedAt: r.editedAt?.toISOString() ?? null,
      mine,
      canEdit: isMessage && canWrite && mine,
      canDelete: isMessage && canWrite && (ctx.isAdmin || mine),
    }
  })
}

/** Gửi một tin vào thread; người thực hiện và người theo dõi đều gửi được. Tin cần có chữ hoặc ảnh. */
export async function addIncidentComment(
  db: DB,
  ctx: AccessContext,
  incidentId: string,
  input: unknown,
): Promise<{ id: string }> {
  const inc = await loadForMember(db, ctx, incidentId)
  const parsed = postSchema.safeParse(input)
  if (!parsed.success) {
    const message = parsed.error.issues[0].message
    throw new ValidationError(message, { body: message })
  }
  const { body, mentionIds, photoIds, incidentRefIds } = parsed.data
  const photos = await incidentPhotos(db, incidentId, photoIds)
  const refs = (await viewableIncidents(db, ctx, [...new Set(incidentRefIds)])).filter((i) => i.id !== incidentId)
  if (!body && photos.length === 0 && refs.length === 0)
    throw new ValidationError('Nhập nội dung, đính ảnh hoặc gắn sự cố', {
      body: 'Nhập nội dung, đính ảnh hoặc gắn sự cố',
    })
  const allowed = new Set((await mentionableFor(db, inc.members)).map((u) => u.id))
  const mentions = [...new Set(mentionIds)].filter((id) => allowed.has(id) && id !== ctx.userId)
  const [row] = await db
    .insert(incidentComments)
    .values({
      incidentId,
      authorId: ctx.userId,
      body,
      mentionIds: mentions,
      photoIds: photos.map((p) => p.id),
      incidentRefIds: refs.map((i) => i.id),
    })
    .returning()
  return { id: row.id }
}

/** Sửa tin của chính mình; ghi dấu "đã sửa". */
export async function updateIncidentComment(
  db: DB,
  ctx: AccessContext,
  commentId: string,
  input: unknown,
): Promise<void> {
  const [row] = await db.select().from(incidentComments).where(eq(incidentComments.id, commentId))
  if (!row) throw new NotFoundError()
  await loadForMember(db, ctx, row.incidentId)
  if (row.kind !== 'message' || row.authorId !== ctx.userId) throw new ForbiddenError()
  const parsed = editSchema.safeParse(input)
  if (!parsed.success) {
    const message = parsed.error.issues[0].message
    throw new ValidationError(message, { body: message })
  }
  await db
    .update(incidentComments)
    .set({ body: parsed.data.body, editedAt: new Date() })
    .where(eq(incidentComments.id, commentId))
}

/** Xoá tin của chính mình (admin xoá được mọi tin). Dòng hệ thống không xoá. */
export async function deleteIncidentComment(db: DB, ctx: AccessContext, commentId: string): Promise<void> {
  const [row] = await db.select().from(incidentComments).where(eq(incidentComments.id, commentId))
  if (!row) throw new NotFoundError()
  await loadForMember(db, ctx, row.incidentId)
  if (row.kind !== 'message' || (!ctx.isAdmin && row.authorId !== ctx.userId)) throw new ForbiddenError()
  await db.delete(incidentComments).where(eq(incidentComments.id, commentId))
}

/** Ghi dòng "Mới → Đang xử lý" vào thread khi trạng thái sự cố đổi (gọi trong cùng transaction với việc đổi). */
export async function recordIncidentStatusEvent(
  tx: Pick<DB, 'insert'>,
  ctx: AccessContext,
  incidentId: string,
  from: IncidentStatus,
  to: IncidentStatus,
): Promise<void> {
  if (from === to) return
  await tx.insert(incidentComments).values({
    incidentId,
    authorId: ctx.userId,
    kind: 'status',
    body: `${INCIDENT_STATUS_LABELS[from] ?? from} → ${INCIDENT_STATUS_LABELS[to] ?? to}`,
  })
}
