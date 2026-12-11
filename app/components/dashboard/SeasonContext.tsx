"use client";

import { useState, useMemo, type ReactNode } from 'react';
import Link from 'next/link';
import { 
  GraduationCap, 
  LayoutGrid, ChevronDown, Heart, TrendingUp, 
  Home, Sparkles, Calendar, Theater, Music, ArrowRight
} from 'lucide-react';
import type { OrgLeaderSummary } from '@/app/lib/db/productions-repo';
import PersonProfileModal, { type PersonCardPreview } from '@/app/components/PersonProfileModal';
import { sortShowsBySession } from '@/app/lib/show-switcher-helpers';

const LEADER_BADGE_COLORS = [
  "bg-indigo-600",
  "bg-emerald-600",
  "bg-pink-600",
  "bg-blue-600",
];

const LINEUP_FILTERS = ["All", "Fall", "Winter", "Spring", "Summer"];

interface SeasonOption {
  id: number | string;
  name: string;
  startDate: string;
  status?: string;
}

interface AcademyClass {
  session: string;
  students: number;
}

interface LineupShow {
  id: number;
  title: string;
  season?: string;
  type?: string;
  productionSession?: string;
  image?: string | null;
  isActive?: boolean;
}

type MetricColor = "blue" | "emerald" | "pink" | "purple";

// Helper to match "Fall 2025" to "2025-2026"
function isItemInSeason(itemSession: string | undefined, seasonName: string | undefined) {
    if (!itemSession || !seasonName) return false;
    if (itemSession === seasonName) return true;

    const seasonParts = seasonName.split('-');
    const startYear = parseInt(seasonParts[0]); 
    const endYear = parseInt(seasonParts[1]);   

    if (isNaN(startYear) || isNaN(endYear)) return false;

    const itemYearMatch = itemSession.match(/\d{4}/);
    if (!itemYearMatch) return false;
    const itemYear = parseInt(itemYearMatch[0]);
    const isFall = itemSession.includes("Fall");
    
    if (itemYear === startYear && isFall) return true;
    if (itemYear === endYear && !isFall) return true;

    return false;
}

export default function SeasonContext({ 
  activeSeasonName, 
  seasons = [],     
  allClasses = [], 
  allShows = [], 
  activeShowStats,
  orgLeaders = []
}: {
  activeSeasonName?: string;
  seasons?: SeasonOption[];
  allClasses?: AcademyClass[];
  allShows?: LineupShow[];
  activeShowStats?: { castCount?: number };
  orgLeaders?: OrgLeaderSummary[];
}) {
  
  // 1. SORT SEASONS
  const sortedSeasons = useMemo(() => {
    return [...seasons].sort((a, b) => {
        return new Date(b.startDate).getTime() - new Date(a.startDate).getTime();
    });
  }, [seasons]);

  const [selectedSeasonName, setSelectedSeasonName] = useState(activeSeasonName || sortedSeasons[0]?.name);
  const [prevActiveSeasonName, setPrevActiveSeasonName] = useState(activeSeasonName);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [lineupFilter, setLineupFilter] = useState("All"); 
  const [selectedLeader, setSelectedLeader] = useState<PersonCardPreview | null>(null);

  if (activeSeasonName !== prevActiveSeasonName) {
    setPrevActiveSeasonName(activeSeasonName);
    if (activeSeasonName) setSelectedSeasonName(activeSeasonName);
  }

  // 2. FILTER DATA FOR SELECTED SEASON
  const seasonData = useMemo(() => {
      const classes = allClasses.filter((c) => isItemInSeason(c.session, selectedSeasonName));
      const shows = sortShowsBySession(
        allShows.filter((s) => isItemInSeason(s.season, selectedSeasonName) || s.season === selectedSeasonName)
      );
      
      const classSessions: Record<string, number> = {};
      classes.forEach((c) => {
          if(!classSessions[c.session]) classSessions[c.session] = 0;
          classSessions[c.session] += c.students;
      });

      return { classes, shows, classSessions };
  }, [allClasses, allShows, selectedSeasonName]);

  // 3. APPLY LINEUP FILTER (The "Buttons" Logic)
  const visibleLineup = useMemo(() => {
      if (lineupFilter === "All") return { 
          shows: seasonData.shows, 
          sessions: Object.entries(seasonData.classSessions) 
      };

      const filteredShows = seasonData.shows.filter((s) => 
          (s.title && s.title.includes(lineupFilter)) || 
          (s.season && s.season.includes(lineupFilter)) ||
          (s.productionSession && s.productionSession.includes(lineupFilter))
      );

      const filteredSessions = Object.entries(seasonData.classSessions).filter(([name]) => 
          name.includes(lineupFilter)
      );

      return { shows: filteredShows, sessions: filteredSessions };
  }, [seasonData, lineupFilter]);

// 3. CALCULATE STATS
  const stats = useMemo(() => {
    const academyCount = seasonData.classes.reduce((acc: number, c) => acc + (c.students || 0), 0);
    const castCount = activeShowStats?.castCount || 0; 
    const totalStudents = academyCount;
    const familyCount = Math.floor(totalStudents * 0.75); 

    return { 
        academyCount, 
        familyCount, 
        totalStudents, 
        castCount, 
        isCurrentSeason: selectedSeasonName === activeSeasonName 
    };
  }, [seasonData, selectedSeasonName, activeSeasonName, activeShowStats]);
  
  const currentSeasonObj = sortedSeasons.find(s => s.name === selectedSeasonName);

  return (
    <div className="bg-zinc-900/50 border border-white/5 rounded-3xl p-6 md:p-8 relative overflow-hidden transition-all group hover:border-white/10">
        {/* Background Decor */}
        <div className="absolute top-0 right-0 p-12 opacity-5 pointer-events-none group-hover:opacity-10 transition-opacity">
            <Heart size={300} className="text-pink-500 rotate-12"/>
        </div>

        {/* HEADER AREA */}
        <div className="flex flex-col xl:flex-row justify-between items-start xl:items-end mb-10 gap-8 relative z-20">
            
            {/* LEFT SIDE: Controls & Title */}
            <div className="flex flex-col gap-4 w-full xl:w-auto">
                
                {/* 1. TOP ROW: Breadcrumbs + Tabs */}
                <div className="flex flex-col md:flex-row md:items-center gap-4 md:gap-8">
                    
                    {/* Breadcrumb / Picker */}
                    <div className="flex items-center gap-2 shrink-0">
                        <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-2 whitespace-nowrap">
                            <LayoutGrid size={14} className="text-blue-400" /> Organization
                        </h2>
                        <span className="text-zinc-600">/</span>
                        
                        <div className="relative">
                            <button 
                                onClick={() => setIsMenuOpen(!isMenuOpen)}
                                className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-400 hover:text-blue-300 transition-colors whitespace-nowrap min-h-[36px] px-2 -mx-2 rounded-lg"
                            >
                                <span>{selectedSeasonName}</span>
                                <ChevronDown size={13} className={`shrink-0 transition-transform ${isMenuOpen ? 'rotate-180' : ''}`}/>
                            </button>
                            
                            {isMenuOpen && (
                                <div className="absolute top-full left-0 mt-2 w-64 bg-zinc-950 border border-white/10 rounded-xl shadow-2xl z-50 overflow-hidden max-h-60 overflow-y-auto custom-scrollbar ring-1 ring-white/10">
                                    {sortedSeasons.map((s) => (
                                        <button
                                            key={s.id}
                                            onClick={() => { setSelectedSeasonName(s.name); setIsMenuOpen(false); }}
                                            className={`w-full text-left px-4 py-3 border-b border-white/5 hover:bg-white/5 transition-colors flex justify-between items-center ${selectedSeasonName === s.name ? 'bg-blue-500/10' : ''}`}
                                        >
                                            <span className={`text-[10px] font-bold uppercase tracking-widest ${selectedSeasonName === s.name ? 'text-blue-400' : 'text-zinc-400'}`}>
                                                {s.name}
                                            </span>
                                            {s.status === "Active" && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]"></span>}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* 2. MOVED FILTERS HERE */}
                    <div className="flex gap-1 bg-zinc-950 p-1 rounded-lg border border-white/5 self-start">
                        {LINEUP_FILTERS.map(filter => (
                            <button
                                key={filter}
                                onClick={() => setLineupFilter(filter)}
                                className={`px-3 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider transition-all ${
                                    lineupFilter === filter 
                                    ? 'bg-zinc-800 text-white shadow-sm' 
                                    : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/5'
                                }`}
                            >
                                {filter}
                            </button>
                        ))}
                    </div>

                </div>
                
                {/* 3. BIG TITLE */}
                <h3 className="text-3xl font-black italic text-white tracking-tight flex items-center gap-3">
                    Season Overview
                    {currentSeasonObj?.status === "Planning" && <span className="px-2 py-0.5 rounded text-[9px] bg-amber-500/10 text-amber-500 border border-amber-500/20 not-italic uppercase tracking-wide">Planning</span>}
                </h3>
            </div>
            
            {/* RIGHT SIDE: Dynamic Organization Leadership Strip */}
            {orgLeaders.length > 0 && (
              <div className="flex flex-wrap gap-3">
                  {orgLeaders.map((staff, i) => (
                      <button
                          type="button"
                          key={staff.id}
                          onClick={() =>
                            setSelectedLeader({
                              personId: staff.id,
                              name: staff.name,
                              role: staff.role,
                              headshot: staff.image,
                              initials: staff.initials,
                              color: LEADER_BADGE_COLORS[i % LEADER_BADGE_COLORS.length],
                            })
                          }
                          title={`View ${staff.name}'s profile`}
                          className="flex items-center gap-3 bg-zinc-950 border border-white/5 rounded-full p-1.5 pr-4 shadow-sm hover:border-white/20 hover:bg-zinc-900 transition-all cursor-pointer text-left group/leader"
                      >
                          {staff.image ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={staff.image}
                              alt={staff.name}
                              className="w-8 h-8 rounded-full object-cover shadow-md"
                            />
                          ) : (
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-black text-white shadow-md ${LEADER_BADGE_COLORS[i % LEADER_BADGE_COLORS.length]}`}>
                                {staff.initials}
                            </div>
                          )}
                          <div className="flex flex-col leading-none">
                              <span className="text-[10px] font-bold text-zinc-300 group-hover/leader:text-white transition-colors">{staff.name.split(' ')[0]}</span>
                              <span className="text-[8px] font-bold text-zinc-500 uppercase tracking-wider">{staff.role.split(' ')[0]}</span>
                          </div>
                      </button>
                  ))}
              </div>
            )}
        </div>

        {/* METRICS GRID */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 relative z-10 mb-10">
            <MetricBox 
                icon={<TrendingUp size={20} />} 
                color="pink" 
                value={stats.academyCount} 
                label="Total Enrollment" 
                sub="Unique Students"
            />
            <MetricBox 
                icon={<Sparkles size={20} />} 
                color="purple" 
                value={stats.isCurrentSeason ? stats.castCount : "---"} 
                label="Active Cast" 
                dim={!stats.isCurrentSeason}
                sub="Included in Enrollment"
            />
            <MetricBox 
                icon={<Home size={20} />} 
                color="emerald" 
                value={`~${stats.familyCount}`} 
                label="Est. Families" 
                sub="Based on 0.75 ratio"
            />
            <MetricBox 
                icon={<GraduationCap size={20} />} 
                color="blue" 
                value={seasonData.classes.length} 
                label="Total Classes" 
                sub="Across all sessions"
            />
        </div>

        {/* SEASON LINEUP GRID (Tabs removed from here) */}
        <div className="relative z-10 pt-6 border-t border-white/5">
            <div className="flex items-center gap-2 mb-6 text-zinc-500">
                <Calendar size={14}/> 
                <h4 className="text-xs font-black uppercase tracking-widest">Season Lineup</h4>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-in slide-in-from-bottom-4 duration-500">
                
                {/* 1. PRODUCTIONS */}
                {visibleLineup.shows.map((show) => (
                    <Link
                        key={show.id}
                        href={`/production/${show.id}/cast`}
                        className="flex items-center gap-4 bg-zinc-950/50 border border-white/5 p-4 rounded-2xl hover:bg-zinc-950 hover:border-white/15 transition-all group/card"
                    >
                        {show.image ? (
                            <div className="w-16 h-11 rounded-xl bg-black/50 border border-white/10 p-1 shrink-0 shadow flex items-center justify-center">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={show.image}
                                    alt={show.title}
                                    className="w-full h-full object-contain rounded-lg"
                                />
                            </div>
                        ) : (
                            <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${show.type?.includes('Lite') ? 'bg-amber-500/10 text-amber-500' : 'bg-blue-500/10 text-blue-500'}`}>
                                {show.type?.includes('Lite') ? <Music size={20}/> : <Theater size={20}/>}
                            </div>
                        )}
                        <div className="flex-1 min-w-0">
                            <h5 className="text-sm font-bold text-white truncate group-hover/card:text-blue-300 transition-colors">{show.title}</h5>
                            <div className="flex items-center gap-2 text-[10px] text-zinc-500 uppercase tracking-wider font-medium">
                                <span>{show.productionSession || "Production"}</span>
                                {show.isActive && <span className="text-emerald-500">• Active</span>}
                            </div>
                        </div>
                        <ArrowRight size={14} className="text-zinc-700 group-hover/card:text-white group-hover/card:translate-x-0.5 transition-all shrink-0"/>
                    </Link>
                ))}

                {/* 2. CLASS SESSIONS */}
                {visibleLineup.sessions.map(([session, count]) => (
                    <div key={session} className="flex items-center gap-4 bg-zinc-950/50 border border-white/5 p-4 rounded-2xl hover:bg-zinc-950 hover:border-white/10 transition-all">
                        <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-pink-500/10 text-pink-500 shrink-0">
                            <GraduationCap size={20}/>
                        </div>
                        <div>
                            <h5 className="text-sm font-bold text-white">{session}</h5>
                            <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-medium">
                                {count} Students Enrolled
                            </span>
                        </div>
                    </div>
                ))}

                {/* EMPTY STATE */}
                {visibleLineup.shows.length === 0 && visibleLineup.sessions.length === 0 && (
                    <div className="col-span-full py-12 text-center border border-dashed border-white/5 rounded-2xl bg-white/5">
                        <p className="text-zinc-500 italic text-xs font-medium">No items found for {lineupFilter}.</p>
                    </div>
                )}
            </div>
        </div>

        {selectedLeader && (
          <PersonProfileModal
            person={selectedLeader}
            onClose={() => setSelectedLeader(null)}
          />
        )}
    </div>
  );
}

function MetricBox({ icon, color, value, label, sub, dim }: {
    icon: ReactNode;
    color: MetricColor;
    value: string | number;
    label: string;
    sub?: string;
    dim?: boolean;
}) {
    const colors: Record<MetricColor, string> = {
        blue: "bg-blue-500/10 text-blue-400 group-hover:bg-blue-500/20",
        emerald: "bg-emerald-500/10 text-emerald-400 group-hover:bg-emerald-500/20",
        pink: "bg-pink-500/10 text-pink-400 group-hover:bg-pink-500/20",
        purple: "bg-purple-500/10 text-purple-400 group-hover:bg-purple-500/20",
    };

    return (
        <div className={`bg-black/40 rounded-2xl p-5 border border-white/5 flex flex-col justify-between h-36 hover:bg-black/60 transition-colors group ${dim ? 'opacity-50 grayscale' : ''}`}>
            <div className={`p-2 w-fit rounded-lg mb-2 transition-colors ${colors[color]}`}>
                {icon}
            </div>
            <div>
                <div className="text-3xl font-black text-white">{value}</div>
                <div className="text-[10px] font-bold uppercase text-zinc-500 tracking-wider">{label}</div>
                {sub && <div className="text-[9px] text-zinc-600 mt-1">{sub}</div>}
            </div>
        </div>
    )
}