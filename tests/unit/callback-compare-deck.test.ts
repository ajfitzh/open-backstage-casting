import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { AuditionDeckPerformer } from "../../app/lib/db/audition-panel-repo.ts";

function createMockPerformer(overrides: Partial<AuditionDeckPerformer> = {}): AuditionDeckPerformer {
  return {
    id: 1,
    originalId: 101,
    performerId: 501,
    auditionNumber: "12",
    name: "Alex Smith",
    preferredName: "Alex",
    avatar: "/uploads/alex.jpg",
    age: "14",
    grade: "9th",
    height: "5'4\"",
    hairColor: "Brown",
    dob: "2012-05-15",
    voiceType: "Mezzo-Soprano",
    vocalRange: "A3-E5",
    song: "Part of Your World",
    monologue: "To be or not to be",
    backingTrack: "track.mp3",
    preferredRoles: "Belle",
    acceptAnyRole: true,
    stageRomance: true,
    willingToAlterAppearance: true,
    fearOfHeights: false,
    otherTalents: "Tap dancing",
    programBio: "Alex is thrilled to audition.",
    priorExperience: "School play",
    medicalNotes: "",
    conflicts: "None",
    conflictsList: [],
    pastRoles: ["Ensemble"],
    status: "called_back",
    callbackStatus: "called_back",
    isCalledBack: true,
    callbackNotifiedAt: null,
    timeSlot: "Saturday 10:00 AM",
    slotId: 1,
    session: "Scheduled",
    isWalkIn: false,
    isCheckedIn: true,
    lobbyNote: "",
    video: null,
    auditionVideoUrl: null,
    danceVideoUrl: null,
    callbackVideoUrl: null,
    vocal: 0,
    acting: 0,
    dance: 0,
    presence: 0,
    actingNotes: "",
    musicNotes: "",
    choreoNotes: "",
    dropInNotes: "",
    adminNotes: "",
    ballots: [],
    auditionConsensus: {
      judgeCount: 0,
      avgVocal: 0,
      avgActing: 0,
      avgDance: 0,
      avgPresence: 0,
      overallAverage: 0,
      votes: { strongYes: 0, yes: 0, maybe: 0, no: 0 },
      suggestedRoles: [],
    },
    callbackConsensus: {
      judgeCount: 0,
      avgVocal: 0,
      avgActing: 0,
      avgDance: 0,
      avgPresence: 0,
      overallAverage: 0,
      votes: { strongYes: 0, yes: 0, maybe: 0, no: 0 },
      suggestedRoles: [],
    },
    ...overrides,
  };
}

describe("Callback Compare Modal metric & fallback normalization", () => {
  it("normalizes voice type and vocal range fallbacks correctly", () => {
    const actorWithRange = createMockPerformer({ vocalRange: "C4-G5", voiceType: "Soprano" });
    const actorWithOnlyVoiceType = createMockPerformer({ vocalRange: "", voiceType: "Alto" });
    const actorWithNeither = createMockPerformer({ vocalRange: "", voiceType: "" });

    const getDisplayRange = (actor: AuditionDeckPerformer) =>
      actor.vocalRange || actor.voiceType || "Range N/A";

    assert.equal(getDisplayRange(actorWithRange), "C4-G5");
    assert.equal(getDisplayRange(actorWithOnlyVoiceType), "Alto");
    assert.equal(getDisplayRange(actorWithNeither), "Range N/A");
  });

  it("handles empty or partial scores gracefully in side-by-side comparison", () => {
    const actor = createMockPerformer({
      auditionConsensus: {
        judgeCount: 2,
        avgVocal: 4.5,
        avgActing: 0,
        avgDance: 3.0,
        avgPresence: 0,
        overallAverage: 3.8,
        votes: { strongYes: 1, yes: 1, maybe: 0, no: 0 },
        suggestedRoles: ["Belle"],
      },
      callbackConsensus: {
        judgeCount: 0,
        avgVocal: 0,
        avgActing: 0,
        avgDance: 0,
        avgPresence: 0,
        overallAverage: 0,
        votes: { strongYes: 0, yes: 0, maybe: 0, no: 0 },
        suggestedRoles: [],
      },
    });

    const formatAvg = (avg: number) => (avg > 0 ? avg.toFixed(1) : "—");
    assert.equal(formatAvg(actor.auditionConsensus.overallAverage), "3.8");
    assert.equal(formatAvg(actor.callbackConsensus.overallAverage), "—");

    const categoryScores = [
      { l: "V", v: actor.callbackConsensus.avgVocal || actor.auditionConsensus.avgVocal },
      { l: "A", v: actor.callbackConsensus.avgActing || actor.auditionConsensus.avgActing },
      { l: "D", v: actor.callbackConsensus.avgDance || actor.auditionConsensus.avgDance },
      { l: "P", v: actor.callbackConsensus.avgPresence || actor.auditionConsensus.avgPresence },
    ].map((s) => ({ label: s.l, display: s.v ? s.v.toFixed(1) : "-" }));

    assert.deepEqual(categoryScores, [
      { label: "V", display: "4.5" },
      { label: "A", display: "-" },
      { label: "D", display: "3.0" },
      { label: "P", display: "-" },
    ]);
  });

  it("selects the optimal video tab based on callback and dance video availability", () => {
    const resolveDefaultTab = (actor: AuditionDeckPerformer) =>
      actor.callbackVideoUrl ? "callback" : actor.danceVideoUrl ? "dance" : "audition";

    const actorWithCallback = createMockPerformer({
      callbackVideoUrl: "https://example.com/cb.mp4",
      auditionVideoUrl: "https://example.com/aud.mp4",
    });
    const actorWithDance = createMockPerformer({
      danceVideoUrl: "https://example.com/dance.mp4",
      auditionVideoUrl: "https://example.com/aud.mp4",
    });
    const actorWithOnlyAudition = createMockPerformer({
      auditionVideoUrl: "https://example.com/aud.mp4",
    });

    assert.equal(resolveDefaultTab(actorWithCallback), "callback");
    assert.equal(resolveDefaultTab(actorWithDance), "dance");
    assert.equal(resolveDefaultTab(actorWithOnlyAudition), "audition");
  });
});

describe("Audition Deck & Callback Performer filtering logic", () => {
  it("filters unscored performers based on current judge ballots", () => {
    const judgeEmail = "director@theater.org";
    const scoredPerson = createMockPerformer({
      id: 1,
      ballots: [
        {
          judgeEmail: "director@theater.org",
          judgeName: "Director",
          judgeRole: "Director",
          round: "audition",
          vocalScore: 4,
          actingScore: 4,
          danceScore: 4,
          stagePresenceScore: 4,
          callbackVote: "yes",
          suggestedRoles: "",
          notes: "",
        },
      ],
    });
    const unscoredPerson = createMockPerformer({
      id: 2,
      ballots: [
        {
          judgeEmail: "choreo@theater.org",
          judgeName: "Choreographer",
          judgeRole: "Choreographer",
          round: "audition",
          vocalScore: null,
          actingScore: null,
          danceScore: 5,
          stagePresenceScore: 4,
          callbackVote: "strong_yes",
          suggestedRoles: "",
          notes: "",
        },
      ],
    });

    const hasJudgeBallot = (p: AuditionDeckPerformer) =>
      p.ballots.some(
        (b) => b.round === "audition" && b.judgeEmail.toLowerCase() === judgeEmail.toLowerCase()
      );

    const performers = [scoredPerson, unscoredPerson];
    const unscoredList = performers.filter((p) => !hasJudgeBallot(p));

    assert.equal(unscoredList.length, 1);
    assert.equal(unscoredList[0].id, 2);
  });

  it("filters performers with video attachments across audition, dance, and callback", () => {
    const p1 = createMockPerformer({ id: 1, auditionVideoUrl: "https://example.com/1.mp4" });
    const p2 = createMockPerformer({ id: 2, danceVideoUrl: "https://example.com/2.mp4" });
    const p3 = createMockPerformer({ id: 3, callbackVideoUrl: "https://example.com/3.mp4" });
    const p4 = createMockPerformer({ id: 4, auditionVideoUrl: null, danceVideoUrl: null, callbackVideoUrl: null });

    const hasVideo = (p: AuditionDeckPerformer) =>
      Boolean(p.auditionVideoUrl || p.danceVideoUrl || p.callbackVideoUrl);

    const videoPerformers = [p1, p2, p3, p4].filter(hasVideo);
    assert.equal(videoPerformers.length, 3);
    assert.deepEqual(videoPerformers.map((p) => p.id), [1, 2, 3]);
  });

  it("filters performers by vocal range and voice type case-insensitively", () => {
    const p1 = createMockPerformer({ id: 1, vocalRange: "Soprano (Bb3-F5)", voiceType: "Soprano" });
    const p2 = createMockPerformer({ id: 2, vocalRange: "Baritone (F2-E4)", voiceType: "Baritone" });
    const p3 = createMockPerformer({ id: 3, vocalRange: "", voiceType: "Tenor" });

    const matchesRange = (p: AuditionDeckPerformer, query: string) =>
      (p.vocalRange || p.voiceType || "").toLowerCase().includes(query.toLowerCase());

    assert.equal([p1, p2, p3].filter((p) => matchesRange(p, "soprano")).length, 1);
    assert.equal([p1, p2, p3].filter((p) => matchesRange(p, "TENOR")).length, 1);
    assert.equal([p1, p2, p3].filter((p) => matchesRange(p, "f2")).length, 1);
    assert.equal([p1, p2, p3].filter((p) => matchesRange(p, "alto")).length, 0);
  });
});

describe("Callback Performer Grid preliminary consensus indicator", () => {
  it("determines preliminary score badge when judge count is less than 2", () => {
    const shouldShowPrelimBadge = (p: AuditionDeckPerformer) =>
      (p.callbackConsensus.judgeCount > 0 && p.callbackConsensus.judgeCount < 2) ||
      (p.callbackConsensus.judgeCount === 0 && p.auditionConsensus.judgeCount === 1);

    const pWith1CallbackJudge = createMockPerformer({
      callbackConsensus: {
        judgeCount: 1,
        avgVocal: 4,
        avgActing: 4,
        avgDance: 4,
        avgPresence: 4,
        overallAverage: 4.0,
        votes: { strongYes: 1, yes: 0, maybe: 0, no: 0 },
        suggestedRoles: [],
      },
    });

    const pWith3CallbackJudges = createMockPerformer({
      callbackConsensus: {
        judgeCount: 3,
        avgVocal: 4.3,
        avgActing: 4.5,
        avgDance: 4.0,
        avgPresence: 4.2,
        overallAverage: 4.2,
        votes: { strongYes: 2, yes: 1, maybe: 0, no: 0 },
        suggestedRoles: [],
      },
    });

    const pUnscoredCallbackWith1AuditionJudge = createMockPerformer({
      auditionConsensus: {
        judgeCount: 1,
        avgVocal: 5,
        avgActing: 5,
        avgDance: 5,
        avgPresence: 5,
        overallAverage: 5.0,
        votes: { strongYes: 1, yes: 0, maybe: 0, no: 0 },
        suggestedRoles: [],
      },
      callbackConsensus: {
        judgeCount: 0,
        avgVocal: 0,
        avgActing: 0,
        avgDance: 0,
        avgPresence: 0,
        overallAverage: 0,
        votes: { strongYes: 0, yes: 0, maybe: 0, no: 0 },
        suggestedRoles: [],
      },
    });

    const pUnscoredCallbackWith3AuditionJudges = createMockPerformer({
      auditionConsensus: {
        judgeCount: 3,
        avgVocal: 4.5,
        avgActing: 4.5,
        avgDance: 4.0,
        avgPresence: 4.5,
        overallAverage: 4.4,
        votes: { strongYes: 2, yes: 1, maybe: 0, no: 0 },
        suggestedRoles: [],
      },
      callbackConsensus: {
        judgeCount: 0,
        avgVocal: 0,
        avgActing: 0,
        avgDance: 0,
        avgPresence: 0,
        overallAverage: 0,
        votes: { strongYes: 0, yes: 0, maybe: 0, no: 0 },
        suggestedRoles: [],
      },
    });

    assert.equal(shouldShowPrelimBadge(pWith1CallbackJudge), true);
    assert.equal(shouldShowPrelimBadge(pWith3CallbackJudges), false);
    assert.equal(shouldShowPrelimBadge(pUnscoredCallbackWith1AuditionJudge), true);
    assert.equal(shouldShowPrelimBadge(pUnscoredCallbackWith3AuditionJudges), false);
  });
});
