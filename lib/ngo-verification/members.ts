import type { NgoEntityType } from './checklist';

export type NgoMemberDocKind = 'pan' | 'aadhaar';

export type NgoMemberRecord = {
  id: string;
  name: string;
  designation: string;
  pan: string;
  aadhaar: string;
};

export type NgoMemberEntityConfig = {
  sectionTitle: string;
  caSectionTitle: string;
  memberLabel: string;
  minimumCount: number;
  minimumNote: string;
  designations: readonly string[];
};

export const NGO_MEMBER_PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const NGO_MEMBER_AADHAAR_RE = /^\d{12}$/;
export const NGO_MEMBER_OTHER_DESIGNATION = 'Other';

export const NGO_MEMBER_ENTITY_CONFIG: Record<NgoEntityType, NgoMemberEntityConfig> = {
  Trust: {
    sectionTitle: 'Trustees Details',
    caSectionTitle: 'Trustees',
    memberLabel: 'Trustee',
    minimumCount: 1,
    minimumNote: 'Minimum 1 trustee required to proceed (lowest state requirement across India).',
    designations: [
      'Trustee',
      'Managing Trustee',
      'Settlor',
      'Author',
      'Chairperson',
      'Secretary',
      'Treasurer',
    ],
  },
  Society: {
    sectionTitle: 'Governing Body / Society Members Details',
    caSectionTitle: 'Governing Body / Society Members',
    memberLabel: 'Member',
    minimumCount: 7,
    minimumNote: 'Minimum 7 members required under the Societies Registration Act, 1860.',
    designations: [
      'President',
      'Vice President',
      'Secretary',
      'Joint Secretary',
      'Treasurer',
      'Governing Body Member',
      'Executive Committee Member',
    ],
  },
  'Section 8': {
    sectionTitle: 'Directors & Members Details',
    caSectionTitle: 'Directors & Members',
    memberLabel: 'Director / Member',
    minimumCount: 4,
    minimumNote:
      'Minimum 4 directors/members required (Private: 2 members + 2 directors; Public: 7 members + 3 directors).',
    designations: [
      'Director',
      'Managing Director',
      'Member',
      'Subscriber',
      'Authorized Signatory',
    ],
  },
};

export function getNgoMemberEntityConfig(entityType: NgoEntityType): NgoMemberEntityConfig {
  return NGO_MEMBER_ENTITY_CONFIG[entityType];
}

export function getMinimumNgoMemberCount(entityType: NgoEntityType): number {
  return NGO_MEMBER_ENTITY_CONFIG[entityType].minimumCount;
}

export function sanitizeNgoMemberId(value: unknown, fallbackIndex = 0): string {
  const cleaned =
    typeof value === 'string'
      ? value.trim().replace(/[^A-Za-z0-9-]/g, '')
      : '';
  return cleaned || `member-${fallbackIndex + 1}`;
}

export function createEmptyNgoMember(
  id = 'member-1',
  defaultDesignation = ''
): NgoMemberRecord {
  return {
    id: sanitizeNgoMemberId(id, 0),
    name: '',
    designation: defaultDesignation,
    pan: '',
    aadhaar: '',
  };
}

export function normalizeNgoMembers(input: unknown): NgoMemberRecord[] {
  if (!Array.isArray(input)) return [];
  const seenIds = new Set<string>();
  const normalized: NgoMemberRecord[] = [];

  for (let index = 0; index < input.length; index++) {
    const raw = input[index];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const record = raw as Record<string, unknown>;
    let id = sanitizeNgoMemberId(record.id, index);
    while (seenIds.has(id)) {
      id = `${id}-${index + 1}`;
    }
    seenIds.add(id);

    normalized.push({
      id,
      name: typeof record.name === 'string' ? record.name.trim() : '',
      designation: typeof record.designation === 'string' ? record.designation.trim() : '',
      pan: typeof record.pan === 'string' ? record.pan.trim().toUpperCase() : '',
      aadhaar: typeof record.aadhaar === 'string' ? record.aadhaar.replace(/\D/g, '') : '',
    });
  }

  return normalized;
}

export function ngoMemberDocumentKey(memberId: string, kind: NgoMemberDocKind): string {
  const safeId = sanitizeNgoMemberId(memberId, 0);
  return `ngoMember_${safeId}_${kind}`;
}

export function parseNgoMemberDocumentKey(
  docKey: string
): { memberId: string; kind: NgoMemberDocKind } | null {
  const match = /^ngoMember_([A-Za-z0-9-]+)_(pan|aadhaar)$/.exec(docKey);
  if (!match) return null;
  return {
    memberId: match[1],
    kind: match[2] as NgoMemberDocKind,
  };
}

export function isNgoMemberDocumentKey(docKey: string): boolean {
  return parseNgoMemberDocumentKey(docKey) !== null;
}

export function getNgoMemberDocumentLabel(
  memberName: string,
  kind: NgoMemberDocKind
): string {
  const docLabel = kind === 'pan' ? 'PAN Card' : 'Aadhaar Card';
  const name = memberName.trim();
  return name ? `${name} — ${docLabel}` : `Member ${docLabel}`;
}

export function validateNgoMembers(
  entityType: NgoEntityType,
  members: NgoMemberRecord[]
): string | null {
  const config = getNgoMemberEntityConfig(entityType);

  if (members.length < config.minimumCount) {
    return `Please add at least ${config.minimumCount} ${config.memberLabel.toLowerCase()}${config.minimumCount === 1 ? '' : 's'} for ${entityType} verification.`;
  }

  for (let index = 0; index < members.length; index++) {
    const member = members[index];
    const label = `${config.memberLabel} ${index + 1}`;
    if (!member.name.trim()) {
      return `Please enter full name for ${label}.`;
    }
    if (!member.designation.trim()) {
      return `Please select or enter designation for ${label} (${member.name.trim()}).`;
    }
    if (!NGO_MEMBER_PAN_RE.test(member.pan.trim().toUpperCase())) {
      return `Please enter a valid 10-character PAN number for ${label} (${member.name.trim()}).`;
    }
    if (!NGO_MEMBER_AADHAAR_RE.test(member.aadhaar.replace(/\s/g, ''))) {
      return `Please enter a valid 12-digit Aadhaar number for ${label} (${member.name.trim()}).`;
    }
  }

  return null;
}
