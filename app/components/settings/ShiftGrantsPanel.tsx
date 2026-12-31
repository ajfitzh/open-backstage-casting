"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Plus, ShieldOff } from "lucide-react";

interface ShiftGrantRow {
  id: number;
  personId: number;
  eventId: number | null;
  productionId: number | null;
  productionTitle: string | null;
  eventDate: string | null;
  startTime: string | null;
  endTime: string | null;
  role: string;
  startsAt: string;
  expiresAt: string;
  acceptedAt: string | null;
  droppedAt: string | null;
  status: string;
}

interface PersonOption {
  id: number;
  name: string;
  email: string;
  roles: string[];
}

interface EventOption {
  id: number;
  productionId: number | null;
  eventDate: string | null;
  startTime: string | null;
  endTime: string | null;
  eventType: string | null;
}

export default function ShiftGrantsPanel({ tenant }: { tenant: string }) {
  const [items, setItems] = useState<ShiftGrantRow[]>([]);
  const [people, setPeople] = useState<PersonOption[]>([]);
  const [events, setEvents] = useState<EventOption[]>([]);
  const [personId, setPersonId] = useState("");
  const [eventId, setEventId] = useState("");
  const [role, setRole] = useState("usher");
  const [startsAt, setStartsAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [revokingId, setRevokingId] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  const selectedEvent = useMemo(
    () => events.find((event) => String(event.id) === eventId) ?? null,
    [events, eventId]
  );

  const applyBundle = useCallback((data: {
    items?: ShiftGrantRow[];
    people?: PersonOption[];
    events?: EventOption[];
  }) => {
    setItems(data.items || []);
    setPeople(data.people || []);
    setEvents(data.events || []);
  }, []);

  const load = useCallback(async () => {
    const res = await fetch(`/api/shift-grants?tenant=${encodeURIComponent(tenant)}`, {
      cache: "no-store",
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Unable to load shift grants.");
    }
    applyBundle(data);
  }, [applyBundle, tenant]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/shift-grants?tenant=${encodeURIComponent(tenant)}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          throw new Error(data.error || "Unable to load shift grants.");
        }
        applyBundle(data);
      } catch (error) {
        if (!active) return;
        setNotice({
          type: "error",
          text: error instanceof Error ? error.message : "Unable to load shift grants.",
        });
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [applyBundle, tenant]);

  const handleEventChange = (nextEventId: string) => {
    setEventId(nextEventId);
    const nextEvent = events.find((event) => String(event.id) === nextEventId);
    if (!nextEvent?.eventDate) return;
    setStartsAt(`${nextEvent.eventDate}T${nextEvent.startTime || "00:00"}`);
    setExpiresAt(`${nextEvent.eventDate}T${nextEvent.endTime || "23:59"}`);
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/shift-grants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenant,
          personId: Number(personId),
          eventId: Number(eventId),
          productionId: selectedEvent?.productionId ?? null,
          role,
          startsAt: startsAt ? new Date(startsAt).toISOString() : undefined,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to create shift grant.");
      setNotice({ type: "success", text: "Shift grant created." });
      setPersonId("");
      await load();
    } catch (error) {
      setNotice({
        type: "error",
        text: error instanceof Error ? error.message : "Unable to create shift grant.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (grantId: number) => {
    setRevokingId(grantId);
    setNotice(null);
    try {
      const res = await fetch(`/api/shift-grants/${grantId}/revoke`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenant }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to revoke shift grant.");
      setNotice({ type: "success", text: "Shift grant revoked." });
      await load();
    } catch (error) {
      setNotice({
        type: "error",
        text: error instanceof Error ? error.message : "Unable to revoke shift grant.",
      });
    } finally {
      setRevokingId(null);
    }
  };

  const peopleById = useMemo(() => {
    return new Map(people.map((person) => [person.id, person]));
  }, [people]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black italic tracking-tight text-slate-900 dark:text-white">
          Shift grants
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
          Assign a volunteer to an event so they can use crew intercom, ticket scanning,
          and check-in on iOS. Staff roles already have that access without a grant.
        </p>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            notice.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
              : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
          }`}
        >
          {notice.text}
        </div>
      )}

      <form
        onSubmit={handleCreate}
        className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-zinc-900/60 sm:grid-cols-2"
      >
        <label className="text-xs font-bold uppercase tracking-widest text-slate-500">
          Person
          <select
            required
            value={personId}
            onChange={(event) => setPersonId(event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 dark:border-white/10 dark:bg-zinc-950 dark:text-white"
          >
            <option value="">Select a person</option>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
                {person.email ? ` · ${person.email}` : ""}
              </option>
            ))}
          </select>
        </label>

        <label className="text-xs font-bold uppercase tracking-widest text-slate-500">
          Event
          <select
            required
            value={eventId}
            onChange={(event) => handleEventChange(event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 dark:border-white/10 dark:bg-zinc-950 dark:text-white"
          >
            <option value="">Select an event</option>
            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {(event.eventDate || "No date") +
                  " · " +
                  (event.eventType || "Event") +
                  (event.startTime ? ` · ${event.startTime}` : "")}
              </option>
            ))}
          </select>
        </label>

        <label className="text-xs font-bold uppercase tracking-widest text-slate-500">
          Role label
          <input
            required
            value={role}
            onChange={(event) => setRole(event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 dark:border-white/10 dark:bg-zinc-950 dark:text-white"
          />
        </label>

        <label className="text-xs font-bold uppercase tracking-widest text-slate-500">
          Starts
          <input
            type="datetime-local"
            value={startsAt}
            onChange={(event) => setStartsAt(event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 dark:border-white/10 dark:bg-zinc-950 dark:text-white"
          />
        </label>

        <label className="text-xs font-bold uppercase tracking-widest text-slate-500">
          Expires
          <input
            type="datetime-local"
            value={expiresAt}
            onChange={(event) => setExpiresAt(event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 dark:border-white/10 dark:bg-zinc-950 dark:text-white"
          />
        </label>

        <div className="flex items-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-60 dark:bg-white dark:text-slate-900"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
            Create grant
          </button>
        </div>
      </form>

      <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10">
        {loading ? (
          <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
            <Loader2 size={16} className="animate-spin" /> Loading grants
          </div>
        ) : items.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No shift grants yet.</p>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-white/10">
            {items.map((item) => {
              const person = peopleById.get(item.personId);
              return (
                <li
                  key={item.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {person?.name || `Person ${item.personId}`} · {item.role}
                    </p>
                    <p className="text-sm text-slate-600 dark:text-zinc-400">
                      {item.productionTitle || "No production"} · {item.eventDate || "No date"}{" "}
                      {item.startTime ? `· ${item.startTime}` : ""} · {item.status}
                    </p>
                  </div>
                  {item.droppedAt ? (
                    <span className="text-xs font-bold uppercase tracking-widest text-slate-400">
                      Revoked
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleRevoke(item.id)}
                      disabled={revokingId === item.id}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 dark:border-white/10 dark:text-zinc-200"
                    >
                      {revokingId === item.id ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <ShieldOff size={14} />
                      )}
                      Revoke
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
