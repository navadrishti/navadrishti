'use client';

import { useState } from 'react';
import { Plus, Trash2, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  NGO_MEMBER_OTHER_DESIGNATION,
  createEmptyNgoMember,
  getNgoMemberEntityConfig,
  type NgoMemberRecord,
} from '@/lib/ngo-verification/members';
import { cn } from '@/lib/utils';
import type { NgoRegistrationType, VerificationFormData } from './types';

interface NgoMembersCardProps {
  entityType: NgoRegistrationType;
  members: NgoMemberRecord[];
  update: (patch: Partial<VerificationFormData>) => void;
}

function nextMemberId(members: NgoMemberRecord[]): string {
  const existing = new Set(members.map((member) => member.id));
  let counter = members.length + 1;
  while (existing.has(`member-${counter}`)) {
    counter += 1;
  }
  return `member-${counter}`;
}

export function NgoMembersCard({ entityType, members, update }: NgoMembersCardProps) {
  const config = getNgoMemberEntityConfig(entityType);
  const [customDesignationIds, setCustomDesignationIds] = useState<Record<string, boolean>>({});
  const meetsMinimum = members.length >= config.minimumCount;

  const setMembers = (nextMembers: NgoMemberRecord[]) => {
    update({ ngoMembers: nextMembers });
  };

  const updateMember = (id: string, patch: Partial<NgoMemberRecord>) => {
    setMembers(
      members.map((member) => (member.id === id ? { ...member, ...patch } : member))
    );
  };

  const handleAddMember = () => {
    setMembers([...members, createEmptyNgoMember(nextMemberId(members))]);
  };

  const handleRemoveMember = (id: string) => {
    if (members.length <= 1) return;
    setCustomDesignationIds((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setMembers(members.filter((member) => member.id !== id));
  };

  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Users className="h-5 w-5 text-slate-600" />
              {config.sectionTitle}
            </CardTitle>
            <CardDescription>{config.minimumNote}</CardDescription>
          </div>
          <Badge
            variant="outline"
            className={cn(
              'shrink-0 self-start',
              meetsMinimum
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-amber-300 bg-amber-50 text-amber-800'
            )}
          >
            {members.length} / {config.minimumCount} minimum
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {members.map((member, index) => {
          const isPredefined = config.designations.includes(member.designation);
          const isCustomDesignation =
            Boolean(customDesignationIds[member.id]) ||
            (member.designation.trim().length > 0 && !isPredefined);
          const selectValue = isCustomDesignation
            ? NGO_MEMBER_OTHER_DESIGNATION
            : isPredefined
              ? member.designation
              : '';

          return (
            <div
              key={member.id}
              data-testid={`ngo-member-block-${index}`}
              className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/50 p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">
                  {config.memberLabel} {index + 1}
                </p>
                {members.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemoveMember(member.id)}
                    aria-label={`Remove ${config.memberLabel} ${index + 1}`}
                    className="h-8 px-2 text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="mr-1 h-3.5 w-3.5" />
                    Remove
                  </Button>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor={`${member.id}-name`}>Full Name *</Label>
                  <Input
                    id={`${member.id}-name`}
                    value={member.name}
                    onChange={(e) => updateMember(member.id, { name: e.target.value })}
                    placeholder="Enter full name as on PAN / Aadhaar"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor={`${member.id}-designation`}>Designation *</Label>
                  <Select
                    value={selectValue}
                    onValueChange={(value) => {
                      if (value === NGO_MEMBER_OTHER_DESIGNATION) {
                        setCustomDesignationIds((prev) => ({ ...prev, [member.id]: true }));
                        updateMember(member.id, {
                          designation: isPredefined ? '' : member.designation,
                        });
                        return;
                      }
                      setCustomDesignationIds((prev) => ({ ...prev, [member.id]: false }));
                      updateMember(member.id, { designation: value });
                    }}
                  >
                    <SelectTrigger id={`${member.id}-designation`}>
                      <SelectValue placeholder="Select designation" />
                    </SelectTrigger>
                    <SelectContent>
                      {config.designations.map((designation) => (
                        <SelectItem key={designation} value={designation}>
                          {designation}
                        </SelectItem>
                      ))}
                      <SelectItem value={NGO_MEMBER_OTHER_DESIGNATION}>
                        Other (Custom Designation)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {isCustomDesignation ? (
                  <div className="space-y-2 md:col-span-2">
                    <Label htmlFor={`${member.id}-custom-designation`}>Custom Designation *</Label>
                    <Input
                      id={`${member.id}-custom-designation`}
                      value={member.designation}
                      onChange={(e) => {
                        setCustomDesignationIds((prev) =>
                          prev[member.id] ? prev : { ...prev, [member.id]: true }
                        );
                        updateMember(member.id, { designation: e.target.value });
                      }}
                      placeholder={`Enter ${config.memberLabel.toLowerCase()} designation`}
                    />
                  </div>
                ) : null}

                <div className="space-y-2">
                  <Label htmlFor={`${member.id}-pan`}>PAN Number *</Label>
                  <Input
                    id={`${member.id}-pan`}
                    value={member.pan}
                    maxLength={10}
                    onChange={(e) => updateMember(member.id, { pan: e.target.value.toUpperCase() })}
                    placeholder="ABCDE1234F"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor={`${member.id}-aadhaar`}>Aadhaar Number *</Label>
                  <Input
                    id={`${member.id}-aadhaar`}
                    value={member.aadhaar}
                    maxLength={12}
                    inputMode="numeric"
                    onChange={(e) =>
                      updateMember(member.id, { aadhaar: e.target.value.replace(/\D/g, '') })
                    }
                    placeholder="12-digit Aadhaar number"
                  />
                </div>
              </div>
            </div>
          );
        })}

        <div className="flex justify-start">
          <Button type="button" variant="outline" onClick={handleAddMember}>
            <Plus className="mr-2 h-4 w-4" />
            Add {config.memberLabel}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
