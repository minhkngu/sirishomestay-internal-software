export {
  employeeSummary,
  listEmployees,
  listEmployeeOptions,
  getEmployee,
  getMyEmployeeId,
  getMyEmployee,
  listEmployeeBankInfo,
  saveEmployee,
  deleteEmployee,
} from './server/employees/service'
export type { EmployeeSummary, EmployeeDetail, EmployeeOption, EmployeeBankInfo } from './server/employees/service'
export { currentSalary, type EmployeeSalary } from './domain/employee-salary'
