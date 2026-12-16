"use client";

import React from "react";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Download,
  Image as ImageIcon,
  Layers,
  Megaphone,
  Music2,
  Plus,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import {
  type ServiceItemKind,
  type ServicePlan,
  type WorshipSong,
} from "@/app/lib/worship-presenter-helpers";

interface ServiceOrderTabProps {
  services: ServicePlan[];
  selectedServiceId: string;
  serviceDraft: ServicePlan;
  setServiceDraft: React.Dispatch<React.SetStateAction<ServicePlan>>;
  songs: WorshipSong[];
  songsById: Record<string, WorshipSong>;
  servicePreviewFramesCount: number;
  newItemKind: ServiceItemKind;
  setNewItemKind: (val: ServiceItemKind) => void;
  newItemTitle: string;
  setNewItemTitle: (val: string) => void;
  newItemRef: string;
  setNewItemRef: (val: string) => void;
  newItemBody: string;
  setNewItemBody: (val: string) => void;
  isPending: boolean;
  handleNewService: () => void;
  handleSelectService: (service: ServicePlan) => void;
  handleDeleteService: (serviceId: string) => void;
  handleAddSongToService: (song: WorshipSong) => void;
  handleDownloadServicePack: () => void;
  handleSaveService: () => void;
  handleAddCustomQueueItem: () => void;
  handleMoveQueueItem: (itemId: string, direction: "up" | "down") => void;
  handleRemoveQueueItem: (itemId: string) => void;
  handleUploadSermonSlides: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export default function ServiceOrderTab({
  services,
  selectedServiceId,
  serviceDraft,
  setServiceDraft,
  songs,
  songsById,
  servicePreviewFramesCount,
  newItemKind,
  setNewItemKind,
  newItemTitle,
  setNewItemTitle,
  newItemRef,
  setNewItemRef,
  newItemBody,
  setNewItemBody,
  isPending,
  handleNewService,
  handleSelectService,
  handleDeleteService,
  handleAddSongToService,
  handleDownloadServicePack,
  handleSaveService,
  handleAddCustomQueueItem,
  handleMoveQueueItem,
  handleRemoveQueueItem,
  handleUploadSermonSlides,
}: ServiceOrderTabProps) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Sidebar: Service Plans + Quick Add Song */}
      <aside className="space-y-4 lg:col-span-4">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-200">Services</h2>
            <button
              type="button"
              onClick={handleNewService}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" />
              New Service
            </button>
          </div>

          <div className="space-y-2">
            {services.length === 0 ? (
              <p className="py-4 text-center text-xs text-zinc-500">
                No saved services yet. Configure one on the right and click Save Service.
              </p>
            ) : (
              services.map((svc) => {
                const active = selectedServiceId === svc.id;
                return (
                  <div
                    key={svc.id}
                    className={`flex items-center justify-between rounded-xl border p-3 ${
                      active
                        ? "border-indigo-500 bg-indigo-500/10"
                        : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-700"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectService(svc)}
                      className="flex-1 text-left"
                    >
                      <div className="text-sm font-medium text-white">{svc.title}</div>
                      <div className="text-xs text-zinc-400">
                        {svc.serviceDate} • {svc.items.length} item
                        {svc.items.length === 1 ? "" : "s"}
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleDeleteService(svc.id)}
                      className="ml-2 rounded p-1 text-zinc-500 hover:text-rose-400"
                      title="Delete service"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Quick Add from Song Library */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <h2 className="text-sm font-semibold text-zinc-200">Add Song to Queue</h2>
          <div className="max-h-[300px] space-y-1.5 overflow-y-auto pr-1">
            {songs.length === 0 ? (
              <p className="text-xs text-zinc-500">
                Add songs in the Song Library tab first.
              </p>
            ) : (
              songs.map((song) => (
                <button
                  key={song.id}
                  type="button"
                  onClick={() => handleAddSongToService(song)}
                  className="flex w-full items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-left text-xs hover:border-indigo-500"
                >
                  <div>
                    <div className="font-medium text-zinc-100">{song.title}</div>
                    <div className="text-[11px] text-zinc-500">
                      {song.songKey ? `Key ${song.songKey} • ` : ""}
                      {song.defaultArrangement.length} sections
                    </div>
                  </div>
                  <Plus className="h-3.5 w-3.5 text-indigo-400" />
                </button>
              ))
            )}
          </div>
        </div>
      </aside>

      {/* Right Workspace: Order of Service Queue */}
      <section className="space-y-5 lg:col-span-8">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-white">Order of Service</h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadServicePack}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-indigo-500"
              >
                <Download className="h-3.5 w-3.5 text-indigo-400" />
                Offline Service Pack (.json)
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleSaveService}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {isPending ? "Saving..." : "Save Service"}
              </button>
            </div>
          </div>

          {/* Service Details */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="space-y-1">
              <span className="text-xs font-medium text-zinc-400">Service Title</span>
              <input
                type="text"
                value={serviceDraft.title}
                onChange={(e) =>
                  setServiceDraft((p) => ({ ...p, title: e.target.value }))
                }
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-zinc-400">Date</span>
              <input
                type="date"
                value={serviceDraft.serviceDate}
                onChange={(e) =>
                  setServiceDraft((p) => ({ ...p, serviceDate: e.target.value }))
                }
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-zinc-400">Room / Campus</span>
              <input
                type="text"
                value={serviceDraft.campusOrRoom || ""}
                onChange={(e) =>
                  setServiceDraft((p) => ({ ...p, campusOrRoom: e.target.value }))
                }
                placeholder="Main Sanctuary"
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </label>
          </div>

          {/* Add Non-Song Queue Item */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Add Announcement, Scripture, Slide Deck, or Logo Hold
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <select
                value={newItemKind}
                onChange={(e) => setNewItemKind(e.target.value as ServiceItemKind)}
                className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
              >
                <option value="announcement">Announcement</option>
                <option value="scripture">Scripture Reading</option>
                <option value="slide_deck">Slide Deck</option>
                <option value="video">Video Clip (MP4/WebM)</option>
                <option value="blank_logo">Blank / Logo Hold</option>
              </select>
              <input
                type="text"
                value={newItemTitle}
                onChange={(e) => setNewItemTitle(e.target.value)}
                placeholder="Item title (e.g. Welcome &amp; Offering)"
                className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={newItemRef}
                onChange={(e) => setNewItemRef(e.target.value)}
                placeholder={
                  newItemKind === "scripture"
                    ? "Reference (e.g. Psalm 23:1-3 ESV)"
                    : newItemKind === "blank_logo"
                      ? "Logo label (e.g. Pre-Service Hold)"
                      : "Optional note"
                }
                className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
              />
            </div>
            {newItemKind !== "blank_logo" && (
              <textarea
                rows={2}
                value={newItemBody}
                onChange={(e) => setNewItemBody(e.target.value)}
                placeholder="Slide body lines (one line per row)..."
                className="w-full rounded-lg border border-zinc-800 bg-zinc-900 p-2.5 text-xs text-white"
              />
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-indigo-500">
                <Upload className="h-3.5 w-3.5 text-indigo-400" />
                Upload Sermon Slides (PNG/JPG/WebP/PDF)
                <input
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={handleUploadSermonSlides}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={handleAddCustomQueueItem}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Plus className="h-3.5 w-3.5" />
                Add to Queue
              </button>
            </div>
          </div>

          {/* Service Queue List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span className="font-semibold uppercase tracking-wider">
                Service Queue ({serviceDraft.items.length} items •{" "}
                {servicePreviewFramesCount} total slides)
              </span>
            </div>

            {serviceDraft.items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-800 py-10 text-center text-xs text-zinc-500">
                Queue is empty. Add songs from the left or add announcements/logo holds above.
              </div>
            ) : (
              serviceDraft.items.map((item, index) => {
                const linkedSong = item.songId ? songsById[item.songId] : undefined;
                const Icon =
                  item.kind === "song"
                    ? Music2
                    : item.kind === "scripture"
                      ? BookOpen
                      : item.kind === "slide_deck"
                        ? Layers
                        : item.kind === "blank_logo"
                          ? ImageIcon
                          : Megaphone;

                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-5 text-center font-mono text-xs text-zinc-500">
                        {index + 1}
                      </span>
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-300">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-sm font-medium text-white">{item.title}</div>
                        <div className="text-xs text-zinc-400">
                          {item.kind === "song" && linkedSong
                            ? `Song • Key ${linkedSong.songKey || "—"} • ${
                                (item.arrangementOverride || linkedSong.defaultArrangement)
                                  .length
                              } slides`
                            : item.kind === "scripture"
                              ? `Scripture • ${item.scriptureRef || "Reading"}`
                              : item.kind === "blank_logo"
                                ? `Logo Hold • ${item.logoLabel || "Blank"}`
                                : item.kind === "slide_deck"
                                  ? `Slide Deck • ${item.slides?.length || 0} slide(s)`
                                  : "Announcement"}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => handleMoveQueueItem(item.id, "up")}
                        className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-30"
                        title="Move up"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={index === serviceDraft.items.length - 1}
                        onClick={() => handleMoveQueueItem(item.id, "down")}
                        className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-30"
                        title="Move down"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveQueueItem(item.id)}
                        className="rounded-md p-1.5 text-zinc-500 hover:bg-rose-500/15 hover:text-rose-400"
                        title="Remove item"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
