import { afterEach, describe, it, expect } from 'vitest'
import { inSandboxRuntime, registerActionRunner, registerSandboxProbe, type ActionRunner } from '@/lib/action-runner'
import { toActionResult } from '@/lib/action-result'
import { ForbiddenError } from '@/domain/errors'

afterEach(() => {
  registerActionRunner(null)
  registerSandboxProbe(null)
})

describe('toActionResult với runner', () => {
  it('không đăng ký runner thì hành vi như cũ', async () => {
    expect(await toActionResult(async () => 5)).toEqual({ ok: true, data: 5 })
  })

  it('có runner thì fn chạy bên trong runner', async () => {
    const events: string[] = []
    const runner: ActionRunner = async (fn) => {
      events.push('vào')
      const out = await fn()
      events.push('ra')
      return out
    }
    registerActionRunner(runner)
    const r = await toActionResult(async () => {
      events.push('fn')
      return 1
    })
    expect(r).toEqual({ ok: true, data: 1 })
    expect(events).toEqual(['vào', 'fn', 'ra'])
  })

  it('rollback:false thì bỏ qua runner', async () => {
    let called = false
    registerActionRunner(async (fn) => {
      called = true
      return fn()
    })
    expect(await toActionResult(async () => 2, { rollback: false })).toEqual({ ok: true, data: 2 })
    expect(called).toBe(false)
  })

  it('ForbiddenError ném trong runner vẫn thành ActionResult lỗi', async () => {
    registerActionRunner(async (fn) => fn())
    const r = await toActionResult(async () => {
      throw new ForbiddenError('Không có quyền')
    })
    expect(r).toEqual({ ok: false, error: 'Không có quyền' })
  })

  it('lỗi lạ trong runner vẫn ném tiếp', async () => {
    registerActionRunner(async (fn) => fn())
    await expect(
      toActionResult(async () => {
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')
  })
})

describe('inSandboxRuntime', () => {
  it('mặc định là false', () => {
    expect(inSandboxRuntime()).toBe(false)
  })
  it('theo hàm đã đăng ký', () => {
    registerSandboxProbe(() => true)
    expect(inSandboxRuntime()).toBe(true)
  })
})
