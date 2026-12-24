import { useAuth } from '../context/AuthContext'

export function usePermissions() {
  const { user, permissions: serverPermissions } = useAuth()
  const role = user?.role || 'member'

  const isAdmin   = role === 'admin'
  const isCEO     = role === 'ceo'
  const isManager = role === 'manager'
  const isHR      = role === 'hr'
  const isMember  = role === 'member'
  const isMgmt    = ['admin', 'ceo', 'hr', 'manager'].includes(role)

  // All nav + action permissions come from the server (/auth/permissions).
  // Empty objects while the API call is in-flight (shows nothing until loaded).
  const nav     = { dashboard: true, profile: true, ...(serverPermissions?.nav     || {}) }
  const actions = { ...(serverPermissions?.actions || {}) }

  // Org role data bundled by /auth/permissions
  const rolePermissions = serverPermissions?.role_permissions || null   // built-in role matrix
  const customRoles     = serverPermissions?.custom_roles     || []     // org custom roles with permissions

  return {
    role, isAdmin, isCEO, isManager, isHR, isMember, isMgmt,
    nav,
    actions,
    rolePermissions,
    customRoles,

    // User management
    // nav.users granted by custom role also opens the page
    canViewUsers:   isAdmin || isHR || isCEO || isManager || nav.users,
    canAddUsers:    isAdmin || isHR || isManager || (nav.users && actions.edit_employee_info),
    canDeleteUser:  isAdmin,
    canAssignRoles: isAdmin,
    canEditAnyUser: isAdmin || isHR || actions.edit_employee_info,

    // Leave
    canApproveLeave:       isAdmin || isHR || isCEO || isManager || actions.approve_leave,
    canApplyLeave:         true,
    canViewAllLeave:       isAdmin || isHR || isCEO || nav.leave,
    canViewLeaveBalances:  isAdmin || isHR || isCEO || isManager || actions.view_team_leave_balance,

    // Attendance
    canViewAllAttendance:  isAdmin || isHR || isCEO || nav.attendance,
    canViewTeamAttendance: isManager || nav.attendance || actions.team_attendance,
    canApproveWFH:         isAdmin || isHR || isCEO || isManager || !!actions.approve_wfh,
    canManageShifts:       isAdmin || isHR || isCEO || !!actions.manage_shifts,
    canManageContractors:  isAdmin || isHR || isCEO || !!actions.manage_contractors,

    // Profile & billing
    canEditAnyProfile:   isAdmin || isHR || actions.edit_employee_info,
    canViewSubscription: isAdmin || isCEO || nav.subscription,
    canEditPayment:      isAdmin || isHR,

    // Salary & Finance — nav.finance controls page visibility; actions control what tabs appear
    canManageSalary:   isAdmin || isHR || actions.run_payroll || actions.view_team_salary,
    canRunPayroll:     isAdmin || isHR || actions.run_payroll,
    canViewOwnSalary:  true,
    canViewTeamSalary: isAdmin || isHR || isCEO || actions.view_team_salary,

    // Leave Policy & Calendar
    canManagePolicy:   isAdmin || isHR || isCEO || actions.leave_policy,
    canManageHolidays: isAdmin || isHR || isCEO || actions.holiday_calendar,

    // Documents
    canUploadDocs: isAdmin || isHR || isManager || nav.users || actions.upload_employee_doc,

    // Policy document library — all employees can view; permission-controlled upload/delete
    canUploadPolicyDocs: isAdmin || actions.upload_policy_docs,

    // Exit Management
    canViewExit:    isAdmin || isHR || isCEO || isManager || nav.exit || actions.approve_exit || actions.manage_fnf,
    canApproveExit: isAdmin || isHR || isCEO || isManager || actions.approve_exit,
    canManageFnF:   isAdmin || isHR || actions.manage_fnf,

    // Notices
    canAddNotice: isAdmin || isHR || isCEO || nav.notices || actions.add_notice,

    // Geofence
    canManageGeofence: isAdmin || isCEO || nav.geofence,

    // Profile change requests
    canApproveProfileRequests: isAdmin || isHR || isCEO || actions.approve_profile_requests,

    // Approve profile edits (alias for permission table)
    canApproveProfileEdits: isAdmin || isHR || isCEO || actions.approve_profile_requests,

    // Devices
    canViewDevices:   isAdmin || isHR || isCEO || nav.devices || actions.manage_devices,
    canManageDevices: isAdmin || isHR || isCEO || actions.manage_devices,

    // Project Management — nav.pm is the sole gate; no role shortcuts
    canViewPM:           !!nav.pm,
    canCreateProject:    isAdmin || isCEO || isManager || actions.pm_create_project,
    canManagePMTasks:    isAdmin || isCEO || isManager || actions.pm_manage_tasks,
    canManagePMTickets:  isAdmin || isCEO || isManager || actions.pm_manage_tickets,
    canManagePMAssets:   isAdmin || isCEO || actions.pm_manage_assets,
    canAssignPMRoles:    isAdmin || isCEO || actions.pm_assign_roles,
  }
}
