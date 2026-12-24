'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { db } from '@/db/client'
import { toActionResult, type ActionResult } from '@/lib/action-result'
import { getRealAccessContext, SANDBOX_COOKIE, SANDBOX_MAX_AGE_SEC } from '@/modules/platform'
import { beginSandbox } from './service'

/** Vào hoặc đổi chế độ xem thử. Kiểm bằng quyền thật của quản trị viên và luôn lưu thật (không rollback). */
export async function startSandbox(input: unknown): Promise<ActionResult> {
  const real = await getRealAccessContext()
  return toActionResult(
    async () => {
      const { cookie } = await beginSandbox(db, real, input)
      ;(await cookies()).set(SANDBOX_COOKIE, cookie, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: process.env.NODE_ENV === 'production',
        maxAge: SANDBOX_MAX_AGE_SEC,
      })
      revalidatePath('/', 'layout')
    },
    { rollback: false },
  )
}

/** Thoát chế độ xem thử. */
export async function exitSandbox(): Promise<ActionResult> {
  await getRealAccessContext()
  return toActionResult(
    async () => {
      ;(await cookies()).delete(SANDBOX_COOKIE)
      revalidatePath('/', 'layout')
    },
    { rollback: false },
  )
}
