"use client";

import React, { useState } from 'react';
import { ChevronUp, Shield, X } from 'lucide-react';
import { ASSIGNABLE_GLOBAL_ROLES } from '@/app/lib/permissions';

interface RoleSimulatorWidgetProps {
  realGlobalRole: string;
  realProductionRole: string | null;
  effectiveGlobalRole: string;
  effectiveProdRole: string | null;
  isSimulating: boolean;
  canViewFinancials: boolean;
  onSimulate: (globalRole: string | null, prodRole: string | null) => void;
  onReset: () => void;
}

export function RoleSimulatorWidget({
  realGlobalRole,
  realProductionRole,
  effectiveGlobalRole,
  effectiveProdRole,
  isSimulating,
  canViewFinancials,
  onSimulate,
  onReset,
}: RoleSimulatorWidgetProps) {
  const [godModeOpen, setGodModeOpen] = useState(false);

  return (
    <div className="fixed bottom-5 right-5 z-50">
      {!godModeOpen ? (
        <button
          type="button"
          onClick={() => setGodModeOpen(true)}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-full border shadow-xl text-xs font-black uppercase tracking-wider backdrop-blur-md transition-all ${
            isSimulating
              ? 'bg-red-950/90 border-red-500/60 text-red-200'
              : 'bg-zinc-950/90 border-white/15 text-zinc-300 hover:text-white hover:border-white/30'
          }`}
        >
          <Shield size={14} className={isSimulating ? 'text-red-400' : 'text-zinc-400'} />
          {isSimulating ? `Simulating: ${effectiveGlobalRole}` : 'Role Simulator'}
          <ChevronUp size={14} />
        </button>
      ) : (
        <div className="bg-zinc-950 border border-red-500/30 shadow-2xl rounded-xl p-4 w-72 backdrop-blur-md">
          <div className="flex items-center gap-2 mb-3 text-red-400 border-b border-white/5 pb-2">
            <Shield size={14} />
            <span className="text-[10px] font-black uppercase tracking-widest">Role Simulator</span>
            <button
              type="button"
              onClick={onReset}
              className="ml-auto text-[10px] underline text-zinc-500 hover:text-white"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => setGodModeOpen(false)}
              aria-label="Minimize Role Simulator"
              className="text-zinc-500 hover:text-white ml-1"
            >
              <X size={14} />
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-[9px] font-bold text-zinc-500 uppercase block mb-1">
                Simulate Global Role
              </label>
              <select
                className="w-full bg-zinc-900 border border-white/10 rounded px-2 py-1 text-xs text-white"
                value={isSimulating ? effectiveGlobalRole : ''}
                onChange={(e) => onSimulate(e.target.value || null, effectiveProdRole)}
              >
                <option value="">Real ({realGlobalRole})</option>
                {ASSIGNABLE_GLOBAL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
                <option value="Student">Student</option>
              </select>
            </div>

            <div>
              <label className="text-[9px] font-bold text-zinc-500 uppercase block mb-1">
                Simulate Show Role
              </label>
              <select
                className="w-full bg-zinc-900 border border-white/10 rounded px-2 py-1 text-xs text-white"
                value={effectiveProdRole || ''}
                onChange={(e) =>
                  onSimulate(
                    effectiveGlobalRole === realGlobalRole ? null : effectiveGlobalRole,
                    e.target.value || null
                  )
                }
              >
                <option value="">Real ({realProductionRole || 'None'})</option>
                <option value="Director">Director</option>
                <option value="Music Director">Music Director</option>
                <option value="Choreographer">Choreographer</option>
                <option value="Stage Manager">Stage Manager</option>
                <option value="Producer">Producer</option>
                <option value="None">None (Standard)</option>
              </select>
            </div>
          </div>

          <div className="mt-3 pt-3 border-t border-white/5 flex gap-2 items-center">
            <div
              className={`h-2 w-2 rounded-full ${
                canViewFinancials ? 'bg-emerald-500' : 'bg-red-500'
              }`}
            />
            <div className="text-[10px] text-zinc-400">
              {canViewFinancials ? 'Can See Financials' : 'Cannot See Financials'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
