/** Tỷ lệ BHXH người lao động đóng (%) khi mức lương chưa chỉnh riêng. */
export const DEFAULT_SOCIAL_INSURANCE_RATE = '8'

/** Tiền BHXH dự tính theo lương căn cứ và tỷ lệ; bảng lương tính bằng số nguyên riêng. */
export const estimateSocialInsurance = (base: string | number, rate?: string | number | null) =>
  Math.round((Number(base) * Number(rate || DEFAULT_SOCIAL_INSURANCE_RATE)) / 100)
