import { useAuth } from '../context/AuthContext'

export function usePermissions() {
  const { user } = useAuth()
  const role = user?.role || 'member'

  const isAdmin   = role === 'admin'
  const isCEO     = role === 'ceo'
  const isManager = role === 'manager'
  const isHR      = role === 'hr'
  const isMember  = role === 'member'
  const isMgmt    = ['admin', 'ceo', 'hr', 'manager'].includes(role)

  return {
    role, isAdmin, isCEO, isManager, isHR, isMember, isMgmt,

    // Nav visibility
    nav: {
      dashboard:    true,
      time:         true,
      leave:        true,
      users:        isAdmin || isHR || isManager,
      attendance:   isMgmt,
      subscription: isAdmin || isCEO,
      finance:      true,
      profile:      true,
    },

    // User management
    canViewUsers:   isAdmin || isHR || isCEO || isManager,
    canAddUsers:    isAdmin || isHR || isManager,
    canDeleteUser:  isAdmin,
    canAssignRoles: isAdmin,
    canEditAnyUser: isAdmin || isHR,

    // Leave
    canApproveLeave: isAdmin || isHR || isCEO || isManager,
    canApplyLeave:   true,
    canViewAllLeave: isAdmin || isHR || isCEO,

    // Attendance
    canViewAllAttendance:  isAdmin || isHR || isCEO,
    canViewTeamAttendance: isManager,

    // Profile & billing
    canEditAnyProfile:   isAdmin || isHR,
    canViewSubscription: isAdmin || isCEO,
    canEditPayment:      isAdmin || isHR,

    // Salary & Finance
    canManageSalary:  isAdmin || isHR,
    canViewOwnSalary: true,
  }
}
