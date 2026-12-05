import type { Role, UserRec } from '../db/types';

export type Permission =
  | 'support'
  | 'patient-manage'
  | 'patient-archive'
  | 'profile-edit'
  | 'propose'
  | 'approve'
  | 'restore-hidden'
  | 'history'
  | 'dashboard'
  | 'backup'
  | 'users'
  | 'facility-settings'
  | 'device-settings'
  | 'audit'
  | 'nomatch-export';

const TABLE: Record<Permission, Role[]> = {
  support: ['admin', 'staff', 'family'],
  'patient-manage': ['admin', 'staff'],
  'patient-archive': ['admin'],
  'profile-edit': ['admin', 'staff', 'family'],
  propose: ['admin', 'staff', 'family'],
  approve: ['admin'],
  'restore-hidden': ['admin', 'staff'],
  history: ['admin', 'staff', 'family'],
  dashboard: ['admin', 'staff'],
  backup: ['admin'],
  users: ['admin'],
  'facility-settings': ['admin'],
  'device-settings': ['admin', 'staff', 'family'],
  audit: ['admin'],
  'nomatch-export': ['admin'],
};

/** 患者に関わる操作では patientId を渡す（家族は担当の患者だけ） */
export function can(user: Pick<UserRec, 'role' | 'patientIds'> | null, perm: Permission, patientId?: string): boolean {
  if (!user) return false;
  if (!TABLE[perm].includes(user.role)) return false;
  if (user.role === 'family' && patientId !== undefined) return user.patientIds.includes(patientId);
  return true;
}

/** 家族が見られる患者に絞る */
export function visiblePatients<T extends { id: string }>(user: Pick<UserRec, 'role' | 'patientIds'> | null, patients: T[]): T[] {
  if (!user) return [];
  return user.role === 'family' ? patients.filter((p) => user.patientIds.includes(p.id)) : patients;
}
