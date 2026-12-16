"use client";

import React from "react";
import type { Props } from "./presenterTypes";
import SongLibraryTab from "./parts/SongLibraryTab";
import ServiceOrderTab from "./parts/ServiceOrderTab";
import WorshipPresenterHeader from "./parts/WorshipPresenterHeader";
// presignData.uploadUrl upload workflow extracted to useWorshipPresenterState
import { useWorshipPresenterState } from "./useWorshipPresenterState";

export default function WorshipPresenterClient({ initialDashboard }: Props) {
  const state = useWorshipPresenterState(initialDashboard);

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-4 md:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <WorshipPresenterHeader
          organizationName={initialDashboard.organizationName}
          songsCount={state.state.songs.length}
          servicesCount={state.state.services.length}
          activeTab={state.activeTab}
          setActiveTab={state.setActiveTab}
        />

        {state.toast && (
          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm ${
              state.toast.kind === "ok"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                : "border-rose-500/30 bg-rose-500/10 text-rose-200"
            }`}
          >
            <span>{state.toast.text}</span>
            <button
              type="button"
              onClick={() => state.setToast(null)}
              className="text-xs opacity-70 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {state.activeTab === "library" && (
          <SongLibraryTab
            filteredSongs={state.filteredSongs}
            songDraft={state.songDraft}
            setSongDraft={state.setSongDraft}
            searchQuery={state.searchQuery}
            setSearchQuery={state.setSearchQuery}
            showImportPanel={state.showImportPanel}
            setShowImportPanel={state.setShowImportPanel}
            importFormat={state.importFormat}
            setImportFormat={state.setImportFormat}
            importText={state.importText}
            setImportText={state.setImportText}
            previewChords={state.previewChords}
            setPreviewChords={state.setPreviewChords}
            draftPreviewSlides={state.draftPreviewSlides}
            isPending={state.isPending}
            handleNewSong={state.handleNewSong}
            handleSelectSong={state.handleSelectSong}
            handleDeleteSong={state.handleDeleteSong}
            handleApplyImport={state.handleApplyImport}
            handleAddBlock={state.handleAddBlock}
            handleUpdateBlock={state.handleUpdateBlock}
            handleRemoveBlock={state.handleRemoveBlock}
            handleAppendToArrangement={state.handleAppendToArrangement}
            handleRemoveFromArrangementAt={state.handleRemoveFromArrangementAt}
            handleMoveArrangementAt={state.handleMoveArrangementAt}
            handleSaveSong={state.handleSaveSong}
            handleImportVideoPsalmSongbook={state.handleImportVideoPsalmSongbook}
          />
        )}

        {state.activeTab === "service" && (
          <ServiceOrderTab
            services={state.state.services}
            selectedServiceId={state.selectedServiceId}
            serviceDraft={state.serviceDraft}
            setServiceDraft={state.setServiceDraft}
            songs={state.state.songs}
            songsById={state.songsById}
            servicePreviewFramesCount={state.servicePreviewFrames.length}
            newItemKind={state.newItemKind}
            setNewItemKind={state.setNewItemKind}
            newItemTitle={state.newItemTitle}
            setNewItemTitle={state.setNewItemTitle}
            newItemRef={state.newItemRef}
            setNewItemRef={state.setNewItemRef}
            newItemBody={state.newItemBody}
            setNewItemBody={state.setNewItemBody}
            isPending={state.isPending}
            handleNewService={state.handleNewService}
            handleSelectService={state.handleSelectService}
            handleDeleteService={state.handleDeleteService}
            handleAddSongToService={state.handleAddSongToService}
            handleDownloadServicePack={state.handleDownloadServicePack}
            handleSaveService={state.handleSaveService}
            handleAddCustomQueueItem={state.handleAddCustomQueueItem}
            handleMoveQueueItem={state.handleMoveQueueItem}
            handleRemoveQueueItem={state.handleRemoveQueueItem}
            handleUploadSermonSlides={state.handleUploadSermonSlides}
          />
        )}
      </div>
    </main>
  );
}
