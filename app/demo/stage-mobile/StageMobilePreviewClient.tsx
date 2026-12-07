"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  DEFAULT_STAGE_CONFIG,
  buildStageActorMarkers,
  resolveVenueStageProfile,
  venueStageProfileToArchitectureMeters,
} from "@/app/[tenant]/(main)/production/[id]/blocking/blocking-math";
import type { BlockingCastMember } from "@/app/[tenant]/(main)/production/[id]/blocking/blocking-types";

const BlockingStage3D = dynamic(
  () => import("@/app/[tenant]/(main)/production/[id]/blocking/BlockingStage3D"),
  {
    ssr: false,
    loading: () => (
      <div className="relative w-full min-h-[58vh] h-[58vh] rounded-2xl border border-zinc-800 bg-zinc-950 md:h-auto md:aspect-[100/65] md:min-h-[320px]" />
    ),
  }
);

const CAST: BlockingCastMember[] = [
  {
    personId: 101,
    name: "Lead Dancer",
    roleName: "Lead",
    allRoles: ["Lead"],
    headshot: null,
    heightInches: 67,
    buildType: "average",
  },
  {
    personId: 102,
    name: "Chorus Left",
    roleName: "Ensemble L",
    allRoles: ["Ensemble L"],
    headshot: null,
    heightInches: 64,
    buildType: "slim",
  },
  {
    personId: 103,
    name: "Chorus Right",
    roleName: "Ensemble R",
    allRoles: ["Ensemble R"],
    headshot: null,
    heightInches: 70,
    buildType: "broad",
  },
];

export default function StageMobilePreviewClient() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedActorId, setSelectedActorId] = useState<string | null>("101");

  const stage = useMemo(() => {
    const venueProfile = resolveVenueStageProfile(null);
    const castById = new Map<string, BlockingCastMember>();
    for (const member of CAST) castById.set(String(member.personId), member);
    return {
      venueProfile,
      stageArch: venueStageProfileToArchitectureMeters(venueProfile),
      castById,
    };
  }, []);

  const actors = useMemo(
    () =>
      buildStageActorMarkers({
        activePositions: {
          "101": { x: 50, y: 62, facingDeg: 0 },
          "102": { x: 34, y: 70, facingDeg: 12 },
          "103": { x: 66, y: 70, facingDeg: -12 },
        },
        previousPositions: null,
        castById: stage.castById,
        effectiveMicAssignments: { "101": 1 },
        highlightedSet: new Set<string>(),
        selectedActorId,
        canEdit: false,
        facingAngles: null,
        actorOpacities: null,
        actorMovements: {},
      }).map((actor) => ({
        ...actor,
        color:
          actor.personId === "101"
            ? "#10b981"
            : actor.personId === "102"
            ? "#38bdf8"
            : "#f59e0b",
      })),
    [selectedActorId, stage.castById]
  );

  return (
    <div className="min-h-[100dvh] bg-zinc-950 text-zinc-100">
      <header
        data-production-header=""
        className="sticky top-0 z-30 flex h-14 items-center border-b border-zinc-800 bg-zinc-950 px-4"
      >
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Production
          </p>
          <p className="truncate text-sm font-bold text-white">She Stoops to Conquer</p>
        </div>
      </header>

      <div data-app-scroll-root="" className="overflow-y-auto">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 p-3 pb-24">
          <p className="text-xs text-zinc-400">
            Blocking Board preview. Pinch the stage to zoom. The page still scrolls outside the canvas.
          </p>
          <BlockingStage3D
            stageConfig={{ ...DEFAULT_STAGE_CONFIG, showGrid: true, showApron: true }}
            stageArchitecture={stage.stageArch}
            stagePresetLabel="Spotsylvania HS"
            showFiveFootGrid
            lightingZones={{ DSC: "#fef3c7", CS: "#e0f2fe" }}
            venueRig={stage.venueProfile.defaultLightingRig}
            setPieces={[]}
            actors={actors}
            selectedActorId={selectedActorId}
            selectedPieceId={null}
            canEdit={false}
            isPlaying={isPlaying}
            onSelectActor={setSelectedActorId}
            onSelectPiece={() => {}}
            onClearSelection={() => setSelectedActorId(null)}
            onTogglePlayPause={() => setIsPlaying((playing) => !playing)}
            onRestart={() => setIsPlaying(false)}
            activeBeatLabel="Opening · Count 1 of 4"
            activeBeatCount={1}
          />
        </div>
      </div>

      <div
        data-crew-intercom=""
        className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
      >
        <div className="mx-auto flex max-w-2xl items-center justify-between rounded-full border border-zinc-800 bg-zinc-950/95 px-3 py-1.5 text-xs text-zinc-200 shadow-xl">
          <span className="font-medium">Crew Intercom</span>
          <span className="rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white">
            Connect
          </span>
        </div>
      </div>
    </div>
  );
}
