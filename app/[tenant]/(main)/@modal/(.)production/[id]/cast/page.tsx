import React from 'react';
import { redirect } from 'next/navigation';
import { getAssignments, getShowById } from '@/app/lib/baserow';
import { requireAuthenticatedUser, requireStaffAccess } from '@/app/lib/auth-guard';
import Modal from '@/app/components/Modal';
import ClickablePeopleGrid from '@/app/components/ClickablePeopleGrid';

export default async function InterceptedCastPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }> | { tenant: string; id: string };
}) {
  const { tenant, id } = await params;
  const productionId = parseInt(id, 10);
  if (!Number.isFinite(productionId)) {
    return (
      <Modal>
        <div className="p-8 text-white">Production not found.</div>
      </Modal>
    );
  }

  const authResult = await requireAuthenticatedUser();
  if (!authResult.ok) redirect("/login");
  const staff = await requireStaffAccess(tenant);
  const canSeeContact = staff.ok;

  const [show, assignments] = await Promise.all([
    getShowById(tenant, productionId),
    getAssignments(tenant, productionId),
  ]);

  const extractString = (val: unknown): string => {
    if (!val) return '';
    if (typeof val === 'string') return val;
    if (typeof val === 'number' || typeof val === 'boolean') return String(val);
    if (Array.isArray(val)) {
      return val
        .map((item) => {
          if (item && typeof item === 'object' && 'value' in item) {
            return extractString((item as { value?: unknown }).value);
          }
          return typeof item === 'string' ? item : '';
        })
        .join(', ');
    }
    if (typeof val === 'object' && 'value' in val) {
      return extractString((val as { value?: unknown }).value);
    }
    return '';
  };

  type LegacyAssignment = {
    id?: number | string;
    headshot?: unknown;
    Headshot?: unknown;
    Performance_Identity?: unknown;
    assignment?: unknown;
    Assignment?: unknown;
    role?: unknown;
    roleName?: unknown;
    personName?: unknown;
    Person?: unknown;
    personId?: number | string | null;
    name?: unknown;
    email?: unknown;
    Email?: unknown;
    phone?: unknown;
    Phone?: unknown;
  };

  const castList = ((assignments || []) as LegacyAssignment[]).map((assignment) => {

    let headshotUrl: string | null = null;
    const rawHeadshot = assignment.headshot || assignment.Headshot;
    if (Array.isArray(rawHeadshot)) {
      const first = rawHeadshot[0];
      if (first && typeof first === "object" && "url" in first && typeof first.url === "string") {
        headshotUrl = first.url;
      }
    } else if (typeof rawHeadshot === "string") {
      headshotUrl = rawHeadshot;
    }

    const rawRole = extractString(assignment.assignment || assignment.Performance_Identity) || 'Unknown Role';
    const cleanRoleName = rawRole.split(' - ')[0].trim();

    return {
      id: assignment.id ?? 0,
      personId: assignment.personId ? Number(assignment.personId) : null,
      name: extractString(assignment.personName || assignment.Person) || 'Unknown Actor',
      roleName: cleanRoleName,
      headshot: headshotUrl,
      email: canSeeContact ? extractString(assignment.email || assignment.Email) : '',
      phone: canSeeContact ? extractString(assignment.phone || assignment.Phone) : '',
    };
  });

  return (
    <Modal>
      <div className="p-8 text-white">
        <h2 className="text-2xl font-black uppercase tracking-tighter mb-1">
          {show?.title} <span className="text-zinc-600">Cast</span>
        </h2>
        <p className="text-sm text-zinc-500 font-bold uppercase tracking-widest mb-6">
          {castList.length} Members • Click any card for details
        </p>

        <ClickablePeopleGrid
          tenant={tenant}
          people={castList}
          roleColorClass="text-blue-400"
        />
      </div>
    </Modal>
  );
}
