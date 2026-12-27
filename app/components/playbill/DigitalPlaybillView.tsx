"use client";

import { useMemo, useState } from "react";
import {
  Calendar,
  Clock,
  Heart,
  MapPin,
  Music,
  Search,
  Sparkles,
  Theater,
  Users,
  BookOpen,
  Wrench,
} from "lucide-react";
import type {
  AssembledDigitalPlaybill,
  PlaybillTabId,
} from "@/app/lib/digital-playbill-helpers";

interface DigitalPlaybillViewProps {
  playbill: AssembledDigitalPlaybill;
  /** When true, renders inside the director preview frame instead of full viewport height. */
  embedded?: boolean;
}

function AvatarBadge({
  name,
  initials,
  headshotUrl,
  showHeadshot,
  size = "md",
}: {
  name: string;
  initials: string;
  headshotUrl: string | null;
  showHeadshot: boolean;
  size?: "sm" | "md";
}) {
  const [imgError, setImgError] = useState(false);
  const dimClass = size === "sm" ? "w-9 h-9 text-xs" : "w-14 h-14 text-sm";

  if (showHeadshot && headshotUrl && !imgError) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={headshotUrl}
        alt={name}
        onError={() => setImgError(true)}
        className={`${dimClass} rounded-full object-cover border border-slate-300 dark:border-zinc-700/80 bg-slate-100 dark:bg-zinc-900 shrink-0`}
        loading="lazy"
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${dimClass} rounded-full bg-gradient-to-br from-amber-500/20 via-slate-200 to-slate-100 dark:via-zinc-800 dark:to-zinc-900 border border-amber-500/30 text-amber-700 dark:text-amber-200 font-semibold flex items-center justify-center shrink-0 tracking-wide`}
    >
      {initials}
    </div>
  );
}

function tabIcon(id: PlaybillTabId) {
  switch (id) {
    case "cast":
      return <Users className="w-3.5 h-3.5" />;
    case "bios":
      return <BookOpen className="w-3.5 h-3.5" />;
    case "program":
      return <Music className="w-3.5 h-3.5" />;
    case "crew":
      return <Wrench className="w-3.5 h-3.5" />;
  }
}

export default function DigitalPlaybillView({
  playbill,
  embedded = false,
}: DigitalPlaybillViewProps) {
  const { cover, directorsNote, castSection, biosSection, programSection, crewSection, acknowledgmentsSection, tabs } =
    playbill;

  const [selectedTab, setSelectedTab] = useState<PlaybillTabId | null>(
    tabs[0]?.id ?? null
  );
  const [selectedTrack, setSelectedTrack] = useState<string>("all");
  const [bioSearch, setBioSearch] = useState("");
  const [highlightedPersonKey, setHighlightedPersonKey] = useState<string | null>(null);

  const activeTab: PlaybillTabId | null = useMemo(() => {
    if (tabs.length === 0) return null;
    if (selectedTab && tabs.some((t) => t.id === selectedTab)) {
      return selectedTab;
    }
    return tabs[0].id;
  }, [selectedTab, tabs]);

  const filteredCastGroups = useMemo(() => {
    if (selectedTrack === "all") return castSection.groups;
    return castSection.groups
      .map((group) => ({
        ...group,
        roles: group.roles
          .map((role) => ({
            ...role,
            performers: role.performers.filter(
              (p) => p.castTrack === null || p.castTrack === selectedTrack
            ),
          }))
          .filter((role) => role.performers.length > 0),
      }))
      .filter((group) => group.roles.length > 0);
  }, [castSection.groups, selectedTrack]);

  const filteredBios = useMemo(() => {
    const q = bioSearch.trim().toLowerCase();
    if (!q) return biosSection.entries;
    return biosSection.entries.filter(
      (entry) =>
        entry.actorName.toLowerCase().includes(q) ||
        entry.roles.some((r) => r.toLowerCase().includes(q)) ||
        (entry.bio?.toLowerCase().includes(q) ?? false)
    );
  }, [biosSection.entries, bioSearch]);

  const handleJumpToBio = (personId: number | null, actorName: string) => {
    if (!biosSection.visible) return;
    const key =
      personId !== null ? `person:${personId}` : `name:${actorName.toLowerCase()}`;
    setBioSearch("");
    setSelectedTab("bios");
    setHighlightedPersonKey(key);
  };

  return (
    <div
      className={`${
        embedded ? "min-h-full" : "min-h-screen"
      } bg-zinc-950 text-zinc-100 selection:bg-amber-500/30`}
    >
      <div className="mx-auto max-w-xl pb-16">
        {/* Cover / Hero */}
        <header className="relative overflow-hidden border-b border-zinc-800/80 bg-gradient-to-b from-zinc-900 via-zinc-950 to-zinc-950">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1"
            style={{ backgroundColor: cover.accentColor }}
          />
          <div className="px-5 pt-6 pb-7">
            <div className="flex items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-2.5 min-w-0">
                {cover.organizationLogoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={cover.organizationLogoUrl}
                    alt={cover.organizationName}
                    className="w-7 h-7 rounded-md object-contain bg-zinc-900 border border-zinc-800 shrink-0"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-md bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                    <Theater className="w-4 h-4 text-amber-400" />
                  </div>
                )}
                <span className="text-xs font-semibold uppercase tracking-widest text-zinc-300 truncate">
                  {cover.organizationName}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300 shrink-0">
                <Sparkles className="w-3 h-3" />
                Playbill
              </span>
            </div>

            {cover.showImageUrl && (
              <div className="mb-5 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-lg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={cover.showImageUrl}
                  alt={cover.title}
                  className="w-full max-h-64 object-cover"
                />
              </div>
            )}

            <div className="space-y-2">
              {cover.subtitle && (
                <p className="text-xs font-medium uppercase tracking-widest text-amber-400/90">
                  {cover.subtitle}
                </p>
              )}
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
                {cover.title}
              </h1>
            </div>

            <div className="mt-4 flex flex-wrap gap-2 text-xs text-zinc-300">
              {cover.dateRangeLabel && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5">
                  <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  {cover.dateRangeLabel}
                </span>
              )}
              {cover.venueName && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5">
                  <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>{cover.venueName}</span>
                </span>
              )}
              {cover.runtimeNote && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  {cover.runtimeNote}
                </span>
              )}
            </div>

            {cover.venueAddress && (
              <p className="mt-2 text-xs text-zinc-400">{cover.venueAddress}</p>
            )}
            {cover.intermissionNote && (
              <p className="mt-2 text-xs text-amber-200/80 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">
                {cover.intermissionNote}
              </p>
            )}
          </div>
        </header>

        {/* Director's Note */}
        {directorsNote.visible && directorsNote.body && (
          <section
            aria-label="Director's Note"
            className="mx-4 mt-5 rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-5"
          >
            <h2 className="text-xs font-semibold uppercase tracking-widest text-amber-400 mb-2.5">
              Director&apos;s Note
            </h2>
            <div className="space-y-3 text-sm leading-relaxed text-zinc-200 whitespace-pre-line">
              {directorsNote.body}
            </div>
            {directorsNote.author && (
              <p className="mt-3 text-xs font-medium text-zinc-400">
                — {directorsNote.author}
              </p>
            )}
          </section>
        )}

        {/* Sticky Section Tabs */}
        {tabs.length > 0 && (
          <nav
            aria-label="Playbill sections"
            className="sticky top-0 z-20 mt-5 border-y border-slate-200 dark:border-zinc-800 bg-slate-50/95 dark:bg-zinc-950/95 backdrop-blur-md px-3 py-2"
          >
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSelectedTab(tab.id)}
                    aria-pressed={isActive}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? "bg-amber-500 text-zinc-950 shadow-sm"
                        : "bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    {tabIcon(tab.id)}
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                        isActive
                          ? "bg-zinc-950/20 text-zinc-950"
                          : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>
        )}

        {/* Active Section Body */}
        <main id="main-content" tabIndex={-1} className="px-4 pt-5 space-y-6 focus:outline-none">
          {tabs.length === 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white/50 dark:bg-zinc-900/50 p-8 text-center shadow-xs dark:shadow-none">
              <Theater className="w-8 h-8 text-slate-400 dark:text-zinc-500 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">
                Program details coming soon
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-500 mt-1">
                Cast, bios, musical numbers, and creative team credits will appear here once published.
              </p>
            </div>
          )}

          {/* CAST LIST */}
          {activeTab === "cast" && castSection.visible && (
            <section aria-label="Cast List" className="space-y-5">
              {castSection.availableTracks.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                  <button
                    type="button"
                    onClick={() => setSelectedTrack("all")}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      selectedTrack === "all"
                        ? "bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                        : "bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-400 border border-slate-200 dark:border-zinc-800 hover:text-slate-900 dark:hover:text-zinc-200"
                    }`}
                  >
                    All Casts
                  </button>
                  {castSection.availableTracks.map((track) => (
                    <button
                      key={track}
                      type="button"
                      onClick={() => setSelectedTrack(track)}
                      className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        selectedTrack === track
                          ? "bg-amber-500/20 text-amber-700 dark:text-amber-200 border border-amber-500/40"
                          : "bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-400 border border-slate-200 dark:border-zinc-800 hover:text-slate-900 dark:hover:text-zinc-200"
                      }`}
                    >
                      {track}
                    </button>
                  ))}
                </div>
              )}

              {filteredCastGroups.map((group) => (
                <div
                  key={group.id}
                  className="rounded-2xl border border-slate-200 dark:border-zinc-800/90 bg-white/70 dark:bg-zinc-900/50 overflow-hidden shadow-xs dark:shadow-none"
                >
                  <div className="border-b border-slate-200 dark:border-zinc-800/80 bg-slate-100/80 dark:bg-zinc-900/90 px-4 py-2.5">
                    <h2 className="text-xs font-semibold uppercase tracking-widest text-amber-800 dark:text-amber-400">
                      {group.label}
                    </h2>
                  </div>
                  <ul className="divide-y divide-slate-100 dark:divide-zinc-800/60">
                    {group.roles.map((role) => (
                      <li
                        key={role.roleKey}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">
                            {role.roleName}
                          </p>
                          {role.isDoubleCast && (
                            <span className="text-[10px] uppercase tracking-wider text-amber-600 dark:text-amber-300/80 font-medium">
                              Double-Cast Role
                            </span>
                          )}
                        </div>
                        <div className="flex flex-col sm:items-end gap-1.5">
                          {role.performers.map((performer, idx) => (
                            <button
                              key={`${role.roleKey}-${performer.personId ?? performer.actorName}-${idx}`}
                              type="button"
                              onClick={() =>
                                handleJumpToBio(performer.personId, performer.actorName)
                              }
                              disabled={!biosSection.visible}
                              className="inline-flex items-center gap-2 text-left sm:text-right group disabled:cursor-default"
                            >
                              {performer.castTrack && (
                                <span className="rounded bg-amber-500/15 border border-amber-500/30 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                                  {performer.castTrack}
                                </span>
                              )}
                              <span
                                className={`text-sm text-slate-700 dark:text-zinc-200 ${
                                  biosSection.visible
                                    ? "group-hover:text-amber-600 dark:group-hover:text-amber-300 underline-offset-4 group-hover:underline"
                                    : ""
                                }`}
                              >
                                {performer.actorName}
                              </span>
                            </button>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          )}

          {/* CAST BIOS & HEADSHOTS */}
          {activeTab === "bios" && biosSection.visible && (
            <section aria-label="Cast Bios" className="space-y-4">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={bioSearch}
                  onChange={(e) => setBioSearch(e.target.value)}
                  placeholder="Search cast member or role..."
                  className="w-full rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:border-amber-500/60 focus:outline-none shadow-xs dark:shadow-none"
                />
              </div>

              {filteredBios.length === 0 ? (
                <p className="text-center text-sm text-slate-500 dark:text-zinc-400 py-8">
                  No cast members matched &ldquo;{bioSearch}&rdquo;.
                </p>
              ) : (
                <div className="space-y-3">
                  {filteredBios.map((entry) => {
                    const isHighlighted = highlightedPersonKey === entry.personKey;
                    return (
                      <article
                        key={entry.personKey}
                        className={`rounded-2xl border p-4 transition-colors shadow-xs dark:shadow-none ${
                          isHighlighted
                            ? "border-amber-500/70 bg-amber-500/10 dark:bg-amber-500/5"
                            : "border-slate-200 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/50"
                        }`}
                      >
                        <div className="flex items-start gap-3.5">
                          <AvatarBadge
                            name={entry.actorName}
                            initials={entry.initials}
                            headshotUrl={entry.headshotUrl}
                            showHeadshot={biosSection.showHeadshots}
                          />
                          <div className="min-w-0 flex-1">
                            <h3 className="text-base font-semibold text-slate-900 dark:text-white leading-snug">
                              {entry.actorName}
                            </h3>
                            <p className="text-xs font-medium text-amber-700 dark:text-amber-300 mt-0.5">
                              {entry.roles.join(" · ")}
                            </p>
                            {entry.castTracks.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {entry.castTracks.map((track) => (
                                  <span
                                    key={track}
                                    className="rounded bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-600 dark:text-zinc-300"
                                  >
                                    {track}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        <p
                          className={`mt-3 text-sm leading-relaxed whitespace-pre-line ${
                            entry.hasBio ? "text-slate-700 dark:text-zinc-200" : "text-slate-400 dark:text-zinc-400 italic"
                          }`}
                        >
                          {entry.bio ?? entry.bioFallback}
                        </p>

                        {entry.congratsAd && (
                          <div className="mt-3 rounded-xl border border-amber-500/30 dark:border-amber-500/20 bg-amber-500/10 dark:bg-amber-500/5 px-3 py-2 text-xs text-amber-800 dark:text-amber-200/90 flex items-start gap-2">
                            <Heart className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5" />
                            <span className="whitespace-pre-line">{entry.congratsAd}</span>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* MUSICAL NUMBERS & SCENES */}
          {activeTab === "program" && programSection.visible && (
            <section aria-label="Musical Numbers and Scenes" className="space-y-4">
              {programSection.acts.map((act) => (
                <div
                  key={act.actLabel}
                  className="rounded-2xl border border-slate-200 dark:border-zinc-800/90 bg-white/70 dark:bg-zinc-900/50 overflow-hidden shadow-xs dark:shadow-none"
                >
                  <div className="border-b border-slate-200 dark:border-zinc-800/80 bg-slate-100/80 dark:bg-zinc-900/90 px-4 py-2.5 flex items-center justify-between">
                    <h2 className="text-xs font-semibold uppercase tracking-widest text-amber-800 dark:text-amber-400">
                      {act.actLabel}
                    </h2>
                    <span className="text-[11px] text-slate-500 dark:text-zinc-500">
                      {act.entries.length} {act.entries.length === 1 ? "item" : "items"}
                    </span>
                  </div>
                  <ol className="divide-y divide-slate-100 dark:divide-zinc-800/60">
                    {act.entries.map((entry, idx) => (
                      <li
                        key={entry.id}
                        className="px-4 py-3 flex items-start gap-3"
                      >
                        <span className="w-6 h-6 rounded-full bg-slate-100 dark:bg-zinc-800/90 border border-slate-300 dark:border-zinc-700/70 text-[11px] font-mono text-slate-600 dark:text-zinc-400 flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-medium text-slate-900 dark:text-white">
                              {entry.title}
                            </p>
                            {entry.isMusicalNumber && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                <Music className="w-2.5 h-2.5" />
                                Musical Number
                              </span>
                            )}
                          </div>
                          {entry.location && (
                            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                              {entry.location}
                            </p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </section>
          )}

          {/* CREATIVE & PRODUCTION TEAM */}
          {activeTab === "crew" && crewSection.visible && (
            <section aria-label="Creative and Production Team" className="space-y-4">
              {crewSection.departments.map((dept) => (
                <div
                  key={dept.department}
                  className="rounded-2xl border border-slate-200 dark:border-zinc-800/90 bg-white/70 dark:bg-zinc-900/50 overflow-hidden shadow-xs dark:shadow-none"
                >
                  <div className="border-b border-slate-200 dark:border-zinc-800/80 bg-slate-100/80 dark:bg-zinc-900/90 px-4 py-2.5">
                    <h2 className="text-xs font-semibold uppercase tracking-widest text-amber-800 dark:text-amber-400">
                      {dept.department}
                    </h2>
                  </div>
                  <ul className="divide-y divide-slate-100 dark:divide-zinc-800/60">
                    {dept.members.map((member) => (
                      <li key={member.id} className="px-4 py-3.5 space-y-2">
                        <div className="flex items-center gap-3">
                          <AvatarBadge
                            name={member.name}
                            initials={member.initials}
                            headshotUrl={member.headshotUrl}
                            showHeadshot={biosSection.showHeadshots}
                            size="sm"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                              {member.name}
                            </p>
                            <p className="text-xs text-amber-700 dark:text-amber-300/90">
                              {member.roleName}
                            </p>
                          </div>
                        </div>
                        {member.bio && (
                          <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300 whitespace-pre-line pl-12">
                            {member.bio}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          )}

          {/* ACKNOWLEDGMENTS & SPONSORS */}
          {acknowledgmentsSection.visible && (
            <section
              aria-label="Sponsors and Acknowledgments"
              className="rounded-2xl border border-slate-200 dark:border-zinc-800/90 bg-white/70 dark:bg-zinc-900/40 p-5 space-y-4 shadow-xs dark:shadow-none"
            >
              <h2 className="text-xs font-semibold uppercase tracking-widest text-amber-600 dark:text-amber-400">
                Special Thanks &amp; Sponsors
              </h2>
              {acknowledgmentsSection.body && (
                <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-300 whitespace-pre-line">
                  {acknowledgmentsSection.body}
                </p>
              )}
              {acknowledgmentsSection.sponsors.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {acknowledgmentsSection.sponsors.map((sponsor, idx) => (
                    <span
                      key={`${sponsor}-${idx}`}
                      className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200"
                    >
                      {sponsor}
                    </span>
                  ))}
                </div>
              )}
            </section>
          )}
        </main>

        <footer className="mt-10 px-5 text-center text-[11px] text-zinc-400">
          <p>
            {cover.organizationName} · Digital Playbill powered by Staged
          </p>
        </footer>
      </div>
    </div>
  );
}
