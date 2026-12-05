import { describe, expect, it } from 'vitest';
import { can, visiblePatients } from './permissions';

describe('権限', () => {
  const admin = { role: 'admin' as const, patientIds: [] };
  const staff = { role: 'staff' as const, patientIds: [] };
  const family = { role: 'family' as const, patientIds: ['p1'] };
  it('役割ごと', () => {
    expect(can(admin, 'backup')).toBe(true);
    expect(can(staff, 'backup')).toBe(false);
    expect(can(staff, 'support', 'p9')).toBe(true);
    expect(can(family, 'dashboard')).toBe(false);
    expect(can(null, 'support')).toBe(false);
  });
  it('家族は担当の患者だけ', () => {
    expect(can(family, 'history', 'p1')).toBe(true);
    expect(can(family, 'history', 'p2')).toBe(false);
    expect(visiblePatients(family, [{ id: 'p1' }, { id: 'p2' }])).toEqual([{ id: 'p1' }]);
  });
});
