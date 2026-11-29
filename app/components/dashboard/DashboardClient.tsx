"use client";

import React, { useState, useTransition } from 'react';
import Link from 'next/link';
import { updateSceneStatus } from '@/app/lib/actions'; 
import { Search, Loader2, Clapperboard, Users, User, ExternalLink } from 'lucide-react';

export interface ShowHubCastMember {
  id: number | string;
  name: string;
  avatar: string | null;
  roles: string[];
  status?: string;
}

export default function DashboardClient({
  scenes,
  castMembers = [],
  productionId,
}: {
  scenes: any[];
  demographics?: any;
  castMembers?: ShowHubCastMember[];
  productionId?: number;
}) {
  const [activeTab, setActiveTab] = useState<'scenes' | 'cast'>('scenes');
  const [filter, setFilter] = useState('');
  const [castFilter, setCastFilter] = useState('');
  
  // Filter scenes based on search
  const filteredScenes = scenes.filter((s: any) => 
    s.name.toLowerCase().includes(filter.toLowerCase()) || 
    s.id.toString().includes(filter)
  );

  // Filter cast members by name or role
  const filteredCast = castMembers.filter((m) => {
    const q = castFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      m.name.toLowerCase().includes(q) ||
      m.roles.some((r) => r.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
       {/* TAB SWITCHER */}
       <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex gap-1.5 bg-zinc-900 p-1.5 rounded-2xl border border-white/10">
             <button
               type="button"
               onClick={() => setActiveTab('scenes')}
               className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                 activeTab === 'scenes'
                   ? 'bg-blue-600 text-white shadow-lg'
                   : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
               }`}
             >
               <Clapperboard size={14} />
               Scene Outline
               <span className="px-1.5 py-0.5 rounded bg-black/25 text-[10px]">
                 {scenes.length}
               </span>
             </button>
             <button
               type="button"
               onClick={() => setActiveTab('cast')}
               className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                 activeTab === 'cast'
                   ? 'bg-indigo-600 text-white shadow-lg'
                   : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
               }`}
             >
               <Users size={14} />
               Cast &amp; Roster
               <span className="px-1.5 py-0.5 rounded bg-black/25 text-[10px]">
                 {castMembers.length}
               </span>
             </button>
          </div>

          {productionId && (
            <Link
              href={`/production/${productionId}/roster`}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-zinc-200 hover:text-white transition-colors"
            >
              Master Roster <ExternalLink size={13} />
            </Link>
          )}
       </div>

       {activeTab === 'scenes' ? (
         <>
           {/* 1. SEARCH BAR */}
           <div className="flex gap-4 mb-6">
              <div className="relative flex-1">
                 <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500" size={18} />
                 <input 
                   type="text" 
                   placeholder="Search scenes..." 
                   value={filter}
                   onChange={(e) => setFilter(e.target.value)}
                   className="w-full bg-zinc-900 border border-white/10 rounded-xl py-3 pl-12 pr-4 text-white focus:outline-none focus:border-blue-500 transition-colors"
                 />
              </div>
           </div>

           {/* 2. THE SCENE LIST */}
           <div className="bg-zinc-900/50 border border-white/10 rounded-2xl overflow-hidden">
              <div className="w-full overflow-x-auto custom-scrollbar">
              <table className="w-full min-w-[540px] text-left border-collapse">
                 <thead>
                    <tr className="border-b border-white/10 text-xs font-bold text-zinc-400 uppercase tracking-wider">
                       <th className="p-4 w-16 text-center">#</th>
                       <th className="p-4">Scene Name</th>
                       <th className="p-4 text-center w-32">Music</th>
                       <th className="p-4 text-center w-32">Dance</th>
                       <th className="p-4 text-center w-32">Block</th>
                    </tr>
                 </thead>
                 <tbody className="divide-y divide-white/5">
                    {filteredScenes.map((scene: any) => (
                       <SceneRow key={scene.id} scene={scene} />
                    ))}
                 </tbody>
              </table>
              </div>
              
              {filteredScenes.length === 0 && (
                 <div className="p-10 text-center text-zinc-400 text-sm">
                    {filter.trim()
                      ? `No scenes found matching "${filter.trim()}".`
                      : "No scenes added to this production yet."}
                 </div>
              )}
           </div>
         </>
       ) : (
         <div className="space-y-4">
           {/* CAST SEARCH */}
           <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500" size={18} />
              <input
                type="text"
                placeholder="Search cast by performer or role..."
                value={castFilter}
                onChange={(e) => setCastFilter(e.target.value)}
                className="w-full bg-zinc-900 border border-white/10 rounded-xl py-3 pl-12 pr-4 text-white focus:outline-none focus:border-indigo-500 transition-colors"
              />
           </div>

           {filteredCast.length === 0 ? (
             <div className="p-10 text-center border border-dashed border-white/10 rounded-2xl bg-zinc-900/30 text-zinc-400 text-sm">
               {castFilter.trim()
                 ? `No cast members matching "${castFilter.trim()}".`
                 : 'No cast assignments recorded for this production yet.'}
             </div>
           ) : (
             <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
               {filteredCast.map((member) => (
                 <div
                   key={member.id}
                   className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-zinc-900/60 border border-white/10 hover:border-indigo-500/40 transition-colors"
                 >
                   <div className="w-11 h-11 rounded-full bg-zinc-800 border border-white/10 flex items-center justify-center text-zinc-500 overflow-hidden shrink-0">
                     {member.avatar ? (
                       /* eslint-disable-next-line @next/next/no-img-element */
                       <img src={member.avatar} alt={member.name} className="w-full h-full object-cover" />
                     ) : (
                       <User size={18} />
                     )}
                   </div>
                   <div className="min-w-0 flex-1">
                     <div className="text-sm font-bold text-white truncate">{member.name}</div>
                     <div className="flex flex-wrap gap-1 mt-1">
                       {member.roles.length > 0 ? (
                         member.roles.map((role) => (
                           <span
                             key={role}
                             className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 text-[10px] font-bold tracking-wide"
                           >
                             {role}
                           </span>
                         ))
                       ) : (
                         <span className="text-[11px] text-zinc-500">Cast Member</span>
                       )}
                     </div>
                   </div>
                 </div>
               ))}
             </div>
           )}
         </div>
       )}
    </div>
  );
}

// --- SUB-COMPONENT: ROW & CLICK LOGIC ---

function StatusCell({ sceneId, type, value, load }: any) {
  const [isPending, startTransition] = useTransition();

  // If load is 0 (e.g., No Dance in this scene), show nothing
  if (load === 0) return <div className="text-zinc-800">-</div>;

  // Cycle Logic: New -> Draft -> Polished -> New
  const getNextStatus = (current: string) => {
     if (!current || current === 'New') return 'Draft';
     if (current === 'Draft') return 'Polished';
     return 'New';
  };

  // Color Logic
  const getColor = (status: string) => {
     if (status === 'Polished') return 'bg-emerald-500 text-emerald-950 shadow-[0_0_15px_rgba(16,185,129,0.4)]';
     if (status === 'Draft') return 'bg-amber-500 text-amber-950 shadow-[0_0_15px_rgba(245,158,11,0.2)]';
     return 'bg-zinc-800 text-zinc-500 hover:bg-zinc-700'; // "New"
  };

  const label = value || "New";

  return (
     <button 
       disabled={isPending}
       onClick={() => startTransition(() => updateSceneStatus(sceneId, type, getNextStatus(value)))}
       className={`
          w-24 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider transition-all transform active:scale-95
          flex items-center justify-center gap-2
          ${getColor(value)}
          ${isPending ? 'opacity-50 cursor-not-allowed' : ''}
       `}
     >
       {isPending ? <Loader2 size={10} className="animate-spin" /> : label}
     </button>
  );
}

function SceneRow({ scene }: any) {
  return (
    <tr className="hover:bg-white/[0.02] transition-colors group">
       <td className="p-4 text-center font-mono text-zinc-600 text-xs">{scene.order}</td>
       <td className="p-4">
          <div className="font-bold text-white group-hover:text-blue-200 transition-colors">{scene.name}</div>
          <div className="text-[10px] text-zinc-500 uppercase font-bold tracking-wider">{scene.pages ? `p. ${scene.pages}` : ''}</div>
       </td>
       <td className="p-4 text-center flex justify-center"><StatusCell sceneId={scene.id} type="music" value={scene.status.music} load={scene.load.music} /></td>
       <td className="p-4 text-center"><div className="flex justify-center"><StatusCell sceneId={scene.id} type="dance" value={scene.status.dance} load={scene.load.dance} /></div></td>
       <td className="p-4 text-center"><div className="flex justify-center"><StatusCell sceneId={scene.id} type="block" value={scene.status.block} load={scene.load.block} /></div></td>
    </tr>
  );
}