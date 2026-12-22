import { describe, expect, it } from 'vitest';
import {
  createEmptyNgoMember,
  getMinimumNgoMemberCount,
  getNgoMemberDocumentLabel,
  getNgoMemberEntityConfig,
  isNgoMemberDocumentKey,
  ngoMemberDocumentKey,
  normalizeNgoMembers,
  parseNgoMemberDocumentKey,
  validateNgoMembers,
} from '@/lib/ngo-verification/members';

function makeMembers(count: number, designation = 'Trustee') {
  return Array.from({ length: count }, (_, idx) => ({
    id: `member-${idx + 1}`,
    name: `Member ${idx + 1}`,
    designation,
    pan: `ABCDE123${idx}F`,
    aadhaar: `12345678901${idx}`,
  }));
}

describe('NGO member configuration & helpers', () => {
  it('enforces entity-specific minimum member counts and titles', () => {
    expect(getMinimumNgoMemberCount('Trust')).toBe(1);
    expect(getMinimumNgoMemberCount('Society')).toBe(7);
    expect(getMinimumNgoMemberCount('Section 8')).toBe(4);

    expect(getNgoMemberEntityConfig('Trust').sectionTitle).toBe('Trustees Details');
    expect(getNgoMemberEntityConfig('Trust').designations).toContain('Managing Trustee');
    expect(getNgoMemberEntityConfig('Society').sectionTitle).toBe('Governing Body / Society Members Details');
    expect(getNgoMemberEntityConfig('Society').designations).toContain('President');
    expect(getNgoMemberEntityConfig('Section 8').sectionTitle).toBe('Directors & Members Details');
    expect(getNgoMemberEntityConfig('Section 8').designations).toContain('Director');
  });

  it('normalizes member PAN, Aadhaar, and IDs safely', () => {
    expect(createEmptyNgoMember('bad id!@#')).toEqual({
      id: 'badid',
      name: '',
      designation: '',
      pan: '',
      aadhaar: '',
    });

    const normalized = normalizeNgoMembers([
      {
        id: 'member 1',
        name: '  Ramesh Kumar ',
        designation: ' Trustee ',
        pan: ' abcde1234f ',
        aadhaar: '1234 5678 9012',
      },
      {
        id: 'member 1',
        name: 'Sita Devi',
        designation: 'Settlor',
        pan: 'FGHIJ5678K',
        aadhaar: '9999-8888-7777',
      },
    ]);

    expect(normalized).toEqual([
      {
        id: 'member1',
        name: 'Ramesh Kumar',
        designation: 'Trustee',
        pan: 'ABCDE1234F',
        aadhaar: '123456789012',
      },
      {
        id: 'member1-2',
        name: 'Sita Devi',
        designation: 'Settlor',
        pan: 'FGHIJ5678K',
        aadhaar: '999988887777',
      },
    ]);
  });

  it('builds and parses member document keys and labels', () => {
    const panKey = ngoMemberDocumentKey('member-1', 'pan');
    const aadhaarKey = ngoMemberDocumentKey('member-1', 'aadhaar');
    expect(panKey).toBe('ngoMember_member-1_pan');
    expect(aadhaarKey).toBe('ngoMember_member-1_aadhaar');
    expect(isNgoMemberDocumentKey(panKey)).toBe(true);
    expect(isNgoMemberDocumentKey('ngoPanCard')).toBe(false);
    expect(parseNgoMemberDocumentKey(panKey)).toEqual({ memberId: 'member-1', kind: 'pan' });
    expect(parseNgoMemberDocumentKey(aadhaarKey)).toEqual({ memberId: 'member-1', kind: 'aadhaar' });
    expect(getNgoMemberDocumentLabel('Ramesh Kumar', 'pan')).toBe('Ramesh Kumar — PAN Card');
    expect(getNgoMemberDocumentLabel('Ramesh Kumar', 'aadhaar')).toBe('Ramesh Kumar — Aadhaar Card');
  });

  it('validates minimum member count and required fields per entity type', () => {
    expect(validateNgoMembers('Trust', [])).toMatch(/at least 1 trustee/i);
    expect(validateNgoMembers('Trust', makeMembers(1, 'Trustee'))).toBeNull();

    expect(validateNgoMembers('Society', makeMembers(6, 'Member'))).toMatch(/at least 7 members/i);
    expect(validateNgoMembers('Society', makeMembers(7, 'Governing Body Member'))).toBeNull();

    expect(validateNgoMembers('Section 8', makeMembers(3, 'Director'))).toMatch(
      /at least 4 director \/ members/i
    );
    expect(
      validateNgoMembers('Section 8', [
        ...makeMembers(2, 'Director'),
        ...makeMembers(2, 'Member').map((m, i) => ({ ...m, id: `member-${i + 3}` })),
      ])
    ).toBeNull();

    expect(
      validateNgoMembers('Trust', [
        { id: 'm1', name: 'Ramesh', designation: '', pan: 'ABCDE1234F', aadhaar: '123456789012' },
      ])
    ).toMatch(/designation/i);

    expect(
      validateNgoMembers('Trust', [
        { id: 'm1', name: 'Ramesh', designation: 'Custom Role', pan: 'BADPAN', aadhaar: '123456789012' },
      ])
    ).toMatch(/10-character PAN/i);

    expect(
      validateNgoMembers('Trust', [
        { id: 'm1', name: 'Ramesh', designation: 'Custom Role', pan: 'ABCDE1234F', aadhaar: '12345' },
      ])
    ).toMatch(/12-digit Aadhaar/i);
  });
});
