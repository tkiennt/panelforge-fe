import type { WorkspaceRole, SystemRole } from '@/types';

/** Resolve the role from the active membership and the authenticated account. */
export function resolveCurrentWorkspaceRole(
  propRole?: WorkspaceRole | null,
  propActiveRoles?: string[],
  propSystemRole?: SystemRole | string,
): string {
  if (propRole) return String(propRole).toUpperCase();
  if (propActiveRoles && propActiveRoles.length > 0) {
    return String(propActiveRoles[0]).toUpperCase();
  }

  if (isAdminRole(propSystemRole)) return 'ADMINISTRATOR';
  if (String(propSystemRole).toUpperCase() === 'PUBLISHER') return 'PUBLISHER';
  return 'USER';
}

export function isAdminRole(role?: SystemRole | WorkspaceRole | string | null): boolean {
  if (!role) return false;
  const norm = String(role).toUpperCase();
  return norm === 'ADMIN' || norm === 'ADMINISTRATOR';
}

export function isRoleAllowed(
  effectiveRole: string,
  allowedRoles: (WorkspaceRole | SystemRole | string)[],
  activeRoles?: string[],
  currentRole?: string,
): boolean {
  const normEffective = effectiveRole.toUpperCase();
  const normalizedAllowed = allowedRoles.map((r) => String(r).toUpperCase());

  // 1. Support ADMIN and ADMINISTRATOR equivalence — allowed only when explicitly listed (BR-07)
  const effectiveMatchesAdmin = isAdminRole(normEffective);
  const currentMatchesAdmin = isAdminRole(currentRole);
  const allowedIncludesAdmin =
    normalizedAllowed.includes('ADMIN') || normalizedAllowed.includes('ADMINISTRATOR');

  if (effectiveMatchesAdmin || currentMatchesAdmin) {
    return allowedIncludesAdmin;
  }

  // 2. Check effective role
  if (normalizedAllowed.includes(normEffective)) {
    return true;
  }

  // 3. Producer (studio director) has access across all production desk screens (except publisher-only)
  if (normEffective === 'PRODUCER' && !normalizedAllowed.includes('PUBLISHER')) {
    return true;
  }

  // 4. Check if user has any active role that matches allowedRoles
  if (activeRoles && activeRoles.length > 0) {
    const hasMatch = activeRoles.some((r) => normalizedAllowed.includes(String(r).toUpperCase()));
    if (hasMatch) return true;
  }

  return false;
}
