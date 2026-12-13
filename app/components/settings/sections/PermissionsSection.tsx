"use client";

import React from 'react';
import { CheckCircle2, Lock, Shield } from 'lucide-react';
import type { Permission } from '@/app/lib/permissions';
import type { PermissionGrant } from './types';

interface PermissionsSectionProps {
  activeShowTitle?: string;
  effectiveGlobalRole: string;
  effectiveProdRole: string | null;
  realGlobalRole: string;
  realProductionRole: string | null;
  checkAccess: (perm: Permission) => { granted: boolean; level: string };
}

export function PermissionsSection({
  activeShowTitle,
  effectiveGlobalRole,
  effectiveProdRole,
  realGlobalRole,
  realProductionRole,
  checkAccess,
}: PermissionsSectionProps) {
  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300">
      <div>
        <h2 className="text-2xl font-black uppercase italic tracking-tighter text-white">
          Security Clearance
        </h2>
        <p className="text-zinc-500 text-sm mb-4">
          Your access level for <span className="text-white font-bold">{activeShowTitle}</span>.
        </p>

        <div className="bg-zinc-900 border border-white/10 p-4 rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-600/10 rounded-lg text-blue-400">
              <Shield size={20} />
            </div>
            <div>
              <h4 className="text-sm font-bold text-white">
                Global Role: {effectiveGlobalRole}
                {effectiveGlobalRole !== realGlobalRole && (
                  <span className="text-red-400 ml-2 text-xs uppercase">(Simulated)</span>
                )}
              </h4>
              <p className="text-xs text-zinc-500">
                Show Role: {effectiveProdRole || 'None'}
                {effectiveProdRole !== realProductionRole && (
                  <span className="text-red-400 ml-2 uppercase">(Simulated)</span>
                )}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6">
        <PermissionGroup
          title="Production Management"
          permissions={[
            { label: 'Cast Grid Access', desc: 'View master cast list.', ...checkAccess('view_cast_list') },
            { label: 'Casting Management', desc: 'Modify roles and assignments.', ...checkAccess('manage_casting') },
            { label: 'Compliance Data', desc: 'Access medical forms.', ...checkAccess('edit_compliance') },
            { label: 'Check-In Kiosk', desc: 'Manage audition and rehearsal check-ins.', ...checkAccess('view_checkin') },
            { label: 'Committees', desc: 'Assign committee volunteers and chairs.', ...checkAccess('manage_committees') },
          ]}
        />

        <PermissionGroup
          title="Financials & Sensitive Data"
          permissions={[
            { label: 'Budget Reports', desc: 'View production budget.', ...checkAccess('view_financials') },
            { label: 'Billing & Invoices', desc: 'View personal billing history.', ...checkAccess('view_billing') },
            { label: 'Sensitive Reports', desc: 'View incident reports.', ...checkAccess('view_sensitive_reports') },
          ]}
        />
      </div>
    </div>
  );
}

function PermissionGroup({ title, permissions }: { title: string; permissions: PermissionGrant[] }) {
  return (
    <div>
      <h3 className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-3 border-b border-white/5 pb-2">
        {title}
      </h3>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {permissions.map((p, i) => (
          <div
            key={i}
            className={`p-4 rounded-xl border flex items-start gap-4 ${
              p.granted
                ? 'bg-zinc-900/80 border-white/10'
                : 'bg-transparent border-white/5 opacity-50'
            }`}
          >
            <div className={`mt-0.5 ${p.granted ? 'text-emerald-500' : 'text-zinc-600'}`}>
              {p.granted ? <CheckCircle2 size={18} /> : <Lock size={18} />}
            </div>
            <div className="flex-1">
              <div className="flex justify-between items-center mb-1">
                <h4 className={`text-sm font-bold ${p.granted ? 'text-white' : 'text-zinc-500'}`}>
                  {p.label}
                </h4>
                {p.granted && (
                  <span className="text-[10px] uppercase font-bold bg-zinc-800 text-zinc-400 px-2 py-0.5 rounded border border-white/5">
                    {p.level}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-500 leading-snug">{p.desc}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
