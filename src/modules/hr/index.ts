export {
  employeeSummary,
  listEmployees,
  listEmployeeOptions,
  getEmployee,
  getMyEmployeeId,
  getMyEmployee,
  saveEmployee,
  deleteEmployee,
} from './server/employees/service'
export type { EmployeeSummary, EmployeeDetail, EmployeeOption } from './server/employees/service'
export { currentSalary, type EmployeeSalary } from './domain/employee-salary'
