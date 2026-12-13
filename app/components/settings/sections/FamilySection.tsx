"use client";

import React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { getSemanticButtonClass } from '@/app/lib/parent-theme';
import { buildFamilyProfileStudentHref } from '@/app/lib/parent-qa-helpers';
import type { FamilyMember } from './types';

interface FamilySectionProps {
  familyMembers: FamilyMember[];
}

export function FamilySection({ familyMembers }: FamilySectionProps) {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
      <div className="flex flex-wrap justify-between items-end gap-4">
        <div>
          <h2 className="text-2xl font-black uppercase italic tracking-tighter text-slate-900 dark:text-white">
            Family Members
          </h2>
          <p className="text-slate-600 dark:text-zinc-500 text-sm">
            Manage dependants and medical forms.
          </p>
        </div>
        <Link
          href="/settings/family"
          className={getSemanticButtonClass(
            'secondary',
            'px-4 py-2 text-xs font-bold rounded-xl transition-colors'
          )}
        >
          Open Master Family Profile
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {familyMembers.length === 0 ? (
          <div className="p-8 border border-dashed border-slate-300 dark:border-zinc-800 rounded-xl text-center text-slate-600 dark:text-zinc-500 text-sm">
            No family members linked to your account.
          </div>
        ) : (
          familyMembers.map((member) => (
            <Link
              key={member.id}
              href={buildFamilyProfileStudentHref(member.id)}
              className="group p-4 bg-slate-50 hover:bg-slate-100 dark:bg-black/20 dark:hover:bg-black/40 border border-slate-200 dark:border-white/5 hover:border-slate-300 dark:hover:border-white/10 rounded-xl transition-all flex items-center justify-between"
            >
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-zinc-800 flex items-center justify-center text-sm font-bold text-slate-700 dark:text-zinc-400 overflow-hidden relative border border-slate-300 dark:border-white/5">
                  {member.image ? (
                    <img
                      src={member.image}
                      alt={member.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    member.name.charAt(0)
                  )}
                </div>
                <div>
                  <h3 className="text-slate-900 dark:text-white font-bold text-sm">
                    {member.name}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-zinc-500">
                    {member.role} • {member.age} yrs old
                  </p>
                </div>
              </div>
              <span className="p-2 group-hover:bg-slate-200 dark:group-hover:bg-zinc-800 rounded-lg text-slate-500 group-hover:text-slate-900 dark:text-zinc-400 dark:group-hover:text-white transition-colors">
                <ChevronRight size={16} />
              </span>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
