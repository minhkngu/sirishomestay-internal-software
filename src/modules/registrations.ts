// Mỗi file có register* chỉ chạy khi được import; file này gom chúng để mọi điểm vào (actions, API route, layout) nạp một lần.
import '@/modules/leasing/server/contracts/lifecycle'
import '@/modules/leasing/server/addenda/service'
import '@/modules/leasing/server/handovers/service'
import { registerIncidentFileOwner } from '@/modules/leasing/server/incidents/service'
import '@/modules/leasing/server/invoices/service'
import '@/modules/meters/server/meters/service'
import '@/modules/short-term/server/stays/service'
import '@/modules/leasing/server/incidents/reminders'
import '@/modules/leasing/server/incidents/deactivation'
import '@/modules/tasks/server/tasks/reminders'
import '@/modules/tasks/server/tasks/deactivation'
import { registerTaskFileOwner } from '@/modules/tasks/server/tasks/service'
import '@/modules/purchasing/server/purchases/service'
import '@/modules/maintenance/server/jobs/service'
import '@/modules/hr-payroll/server/adjustments/service'
import '@/modules/hr-payroll/server/payroll/reminders'
import '@/modules/hr-attendance/server/attendance/reminders'
import '@/modules/hr-attendance/server/corrections/service'
import '@/modules/purchasing/server/purchases/reminders'
import '@/modules/approvals/server/advance-fund'
import '@/modules/payments/server/requests/service'
import '@/modules/platform/server/sandbox/runner'
import { registerPaymentIncidentView } from '@/modules/payments/server/requests/incident-view'

registerIncidentFileOwner()
registerTaskFileOwner()
registerPaymentIncidentView()
