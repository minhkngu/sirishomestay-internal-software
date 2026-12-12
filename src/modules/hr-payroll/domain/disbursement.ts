/** Số nguyên đồng; tiền giữ lại vẫn thuộc số chưa chi. */
export function calculateDisbursement({ due, retained, paid }: { due: number; retained: number; paid: number }) {
  if (!Number.isSafeInteger(due) || ![retained, paid].every((value) => Number.isSafeInteger(value) && value >= 0))
    throw new Error('Số tiền phải là số nguyên không âm')
  return { remaining: due - retained - paid, outstanding: due - paid }
}
