"use client";

import React from "react";
import { Download, Plus, Printer, QrCode, Scissors } from "lucide-react";
import {
  CastMeasurementItem,
  CostumePullSheetProps,
  GarmentWithQr,
} from "./costumeTypes";
import CastMeasurementsTable from "./parts/CastMeasurementsTable";
import GarmentInventoryView from "./parts/GarmentInventoryView";
import PrintableQrSheet from "./parts/PrintableQrSheet";
import { useCostumePullSheetState } from "./useCostumePullSheetState";

export type { CastMeasurementItem, GarmentWithQr };

export default function CostumePullSheet(props: CostumePullSheetProps) {
  const { showTitle = "Production", tenant, productionId } = props;
  const state = useCostumePullSheetState(props);

  return (
    <div className="space-y-6">
      {/* Main Screen UI (hidden when printing QR labels) */}
      <div className="print:hidden bg-zinc-900 border border-white/5 rounded-3xl p-6 sm:p-8 shadow-xl space-y-6">
        {/* Header + Tabs */}
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 border-b border-white/5 pb-6">
          <div>
            <h2 className="text-2xl font-black text-white tracking-tighter flex items-center gap-2 mb-1">
              <Scissors className="text-pink-500" /> Wardrobe &amp; Costume Studio
            </h2>
            <p className="text-sm font-bold text-zinc-500 uppercase tracking-widest">
              {showTitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex bg-zinc-950 p-1 rounded-xl border border-white/10">
              <button
                type="button"
                onClick={() => state.setActiveTab("pullsheet")}
                className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
                  state.activeTab === "pullsheet"
                    ? "bg-pink-600 text-white shadow"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <Scissors size={14} /> Pull Sheet ({state.castList.length})
              </button>
              <button
                type="button"
                onClick={() => state.setActiveTab("inventory")}
                className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
                  state.activeTab === "inventory"
                    ? "bg-pink-600 text-white shadow"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <QrCode size={14} /> Stock &amp; QR Labels ({state.garments.length})
              </button>
            </div>

            {state.activeTab === "pullsheet" ? (
              <button
                type="button"
                onClick={state.handleExportCSV}
                className="px-5 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white rounded-xl font-black text-xs uppercase tracking-widest transition-all flex items-center gap-2"
              >
                <Download size={15} /> Export CSV
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => window.print()}
                  disabled={state.printableGarments.length === 0}
                  className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-white rounded-xl font-black text-xs uppercase tracking-widest transition-all flex items-center gap-2"
                >
                  <Printer size={15} /> Print{" "}
                  {state.selectedForPrint.size > 0
                    ? `${state.selectedForPrint.size} Labels`
                    : "All QR Labels"}
                </button>
                <button
                  type="button"
                  onClick={() => state.setShowAddForm((prev) => !prev)}
                  className="px-5 py-2.5 bg-pink-600 hover:bg-pink-500 text-white rounded-xl font-black text-xs uppercase tracking-widest shadow-lg transition-all flex items-center gap-2"
                >
                  <Plus size={15} /> Add Garment
                </button>
              </>
            )}
          </div>
        </div>

        {state.activeTab === "pullsheet" && (
          <CastMeasurementsTable
            castList={state.castList}
            garments={state.garments}
            missingCount={state.missingCount}
            editingPersonId={state.editingPersonId}
            measureDraft={state.measureDraft}
            savingMeasure={state.savingMeasure}
            setMeasureDraft={state.setMeasureDraft}
            setEditingPersonId={state.setEditingPersonId}
            startEditMeasurements={state.startEditMeasurements}
            handleSaveMeasurements={state.handleSaveMeasurements}
          />
        )}

        {state.activeTab === "inventory" && (
          <GarmentInventoryView
            tenant={tenant}
            productionId={productionId}
            showTitle={showTitle}
            castList={state.castList}
            filteredGarments={state.filteredGarments}
            scanQuery={state.scanQuery}
            setScanQuery={state.setScanQuery}
            scanResult={state.scanResult}
            setScanResult={state.setScanResult}
            scanError={state.scanError}
            setScanError={state.setScanError}
            searchingSku={state.searchingSku}
            cameraScannerOpen={state.cameraScannerOpen}
            setCameraScannerOpen={state.setCameraScannerOpen}
            handleSkuLookup={state.handleSkuLookup}
            handleCameraDecoded={state.handleCameraDecoded}
            costumeLoadOutProgress={state.costumeLoadOutProgress}
            stillCheckedOutGarments={state.stillCheckedOutGarments}
            onlyCheckedOut={state.onlyCheckedOut}
            setOnlyCheckedOut={state.setOnlyCheckedOut}
            confirmBulkReturn={state.confirmBulkReturn}
            setConfirmBulkReturn={state.setConfirmBulkReturn}
            bulkReturning={state.bulkReturning}
            bulkReturnNotice={state.bulkReturnNotice}
            setBulkReturnNotice={state.setBulkReturnNotice}
            handleBulkReturnShowGarments={state.handleBulkReturnShowGarments}
            checkingOutId={state.checkingOutId}
            handleGarmentCheckout={state.handleGarmentCheckout}
            showAddForm={state.showAddForm}
            setShowAddForm={state.setShowAddForm}
            category={state.category}
            setCategory={state.setCategory}
            skuInput={state.skuInput}
            setSkuInput={state.setSkuInput}
            binLocation={state.binLocation}
            setBinLocation={state.setBinLocation}
            notes={state.notes}
            setNotes={state.setNotes}
            chest={state.chest}
            setChest={state.setChest}
            waist={state.waist}
            setWaist={state.setWaist}
            hips={state.hips}
            setHips={state.setHips}
            inseam={state.inseam}
            setInseam={state.setInseam}
            shoeSize={state.shoeSize}
            setShoeSize={state.setShoeSize}
            photoUrl={state.photoUrl}
            uploadingPhoto={state.uploadingPhoto}
            savingGarment={state.savingGarment}
            garmentError={state.garmentError}
            handlePhotoUpload={state.handlePhotoUpload}
            handleCreateGarment={state.handleCreateGarment}
            handleDeleteGarment={state.handleDeleteGarment}
            selectedForPrint={state.selectedForPrint}
            togglePrintSelection={state.togglePrintSelection}
          />
        )}
      </div>

      <PrintableQrSheet
        showTitle={showTitle}
        printableGarments={state.printableGarments}
      />
    </div>
  );
}
