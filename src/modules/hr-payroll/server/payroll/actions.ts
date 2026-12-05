'use server'
import '@/modules/registrations'

export async function finalizePayrollAction(month: string) {
  void month
  return { ok: false as const, error: 'Không còn sử dụng thao tác chốt kỳ lương' }
}
export async function reopenPayrollAction(input: unknown) {
  void input
  return { ok: false as const, error: 'Không còn sử dụng thao tác mở lại kỳ lương' }
}
