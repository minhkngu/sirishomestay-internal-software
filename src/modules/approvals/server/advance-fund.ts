import { getFinanceCashOfAdvance, releaseFinanceCashOfAdvance } from '@/modules/cashbook'
import { registerAdvanceFund } from '@/modules/hr-payroll'

registerAdvanceFund({ spentOn: getFinanceCashOfAdvance, release: releaseFinanceCashOfAdvance })
