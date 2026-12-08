// Mỗi file có register* chỉ chạy khi được import; file này gom chúng để mọi điểm vào (actions, API route, layout) nạp một lần.
import '@/modules/leasing/server/contracts/lifecycle'
import '@/modules/leasing/server/addenda/service'
import '@/modules/leasing/server/handovers/service'
import { registerIncidentFileOwner } from '@/modules/leasing/server/incidents/service'
import '@/modules/leasing/server/invoices/service'
import '@/modules/meters/server/meters/service'
import '@/modules/short-term/server/stays/service'
import '@/modules/leasing/server/incidents/reminders'
import '@/modules/tasks/server/tasks/reminders'
import '@/modules/purchasing/server/purchases/service'
import '@/modules/maintenance/server/jobs/service'
import '@/modules/hr-payroll/server/adjustments/service'
import '@/modules/hr-payroll/server/payroll/reminders'
import '@/modules/hr-attendance/server/attendance/reminders'
import '@/modules/purchasing/server/purchases/reminders'
import '@/modules/payments/server/requests/service'

registerIncidentFileOwner()
