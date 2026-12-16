"use client";

import { useMemo, useState } from "react";
import {
  bulkReturnShowGarmentsAction,
  checkoutGarmentItem,
  createGarmentItem,
  deleteGarmentItem,
  lookupGarmentBySku,
  saveActorMeasurements,
} from "@/app/actions/wardrobe";
import {
  computeCheckoutProgress,
  filterStillCheckedOutGarments,
} from "@/app/lib/features-helpers";
import {
  CastMeasurementItem,
  CostumePullSheetProps,
  GarmentWithQr,
  parseOptionalNum,
} from "./costumeTypes";

export function useCostumePullSheetState({
  tenant = "",
  productionId = 0,
  castWithMeasurements = [],
  showTitle = "Production",
  initialGarments = [],
}: CostumePullSheetProps) {
  const [activeTab, setActiveTab] = useState<"pullsheet" | "inventory">("pullsheet");
  const [castList, setCastList] = useState<CastMeasurementItem[]>(castWithMeasurements);
  const [garments, setGarments] = useState<GarmentWithQr[]>(initialGarments);

  // Pull sheet measurement editor state
  const [editingPersonId, setEditingPersonId] = useState<number | null>(null);
  const [measureDraft, setMeasureDraft] = useState({
    height: "",
    chest: "",
    waist: "",
    hips: "",
    inseam: "",
    shoeSize: "",
  });
  const [savingMeasure, setSavingMeasure] = useState(false);

  // Inventory search / barcode scanner state
  const [scanQuery, setScanQuery] = useState("");
  const [scanResult, setScanResult] = useState<GarmentWithQr | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [searchingSku, setSearchingSku] = useState(false);
  const [cameraScannerOpen, setCameraScannerOpen] = useState(false);

  // Add garment form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [category, setCategory] = useState("Costume");
  const [skuInput, setSkuInput] = useState("");
  const [binLocation, setBinLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [chest, setChest] = useState("");
  const [waist, setWaist] = useState("");
  const [hips, setHips] = useState("");
  const [inseam, setInseam] = useState("");
  const [shoeSize, setShoeSize] = useState("");
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingGarment, setSavingGarment] = useState(false);
  const [garmentError, setGarmentError] = useState<string | null>(null);

  // Label print selection & checkout state
  const [selectedForPrint, setSelectedForPrint] = useState<Set<number>>(new Set());
  const [checkingOutId, setCheckingOutId] = useState<number | null>(null);
  const [onlyCheckedOut, setOnlyCheckedOut] = useState(false);
  const [confirmBulkReturn, setConfirmBulkReturn] = useState(false);
  const [bulkReturning, setBulkReturning] = useState(false);
  const [bulkReturnNotice, setBulkReturnNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const costumeLoadOutProgress = useMemo(
    () =>
      computeCheckoutProgress(
        garments.map((g) => ({
          status: g.status || "Available",
          assignedProductionId: g.assignedProductionId,
        })),
        productionId > 0 ? productionId : null
      ),
    [garments, productionId]
  );

  const stillCheckedOutGarments = useMemo(
    () => filterStillCheckedOutGarments(garments, productionId > 0 ? productionId : null),
    [garments, productionId]
  );

  const handleGarmentCheckout = async (
    garmentId: number,
    nextStatus: "Checked Out" | "Available",
    assignedPersonId?: number | null
  ) => {
    if (!tenant || !productionId) return;
    setCheckingOutId(garmentId);
    const res = await checkoutGarmentItem(tenant, productionId, garmentId, {
      status: nextStatus,
      assignedProductionId: productionId,
      assignedPersonId: nextStatus === "Checked Out" ? (assignedPersonId ?? null) : null,
    });
    setCheckingOutId(null);
    if (res.success) {
      setGarments((prev) => prev.map((g) => (g.id === garmentId ? res.item : g)));
      if (scanResult?.id === garmentId) {
        setScanResult(res.item);
      }
    }
  };

  const handleBulkReturnShowGarments = async () => {
    if (!tenant || !productionId) return;
    setBulkReturning(true);
    setBulkReturnNotice(null);
    const res = await bulkReturnShowGarmentsAction(tenant, productionId);
    setBulkReturning(false);
    setConfirmBulkReturn(false);
    if (res.success) {
      const returnedSet = new Set(res.returnedIds);
      setGarments((prev) =>
        prev.map((g) =>
          returnedSet.has(g.id)
            ? {
                ...g,
                status: "Available",
                assignedPersonId: null,
                assignedPersonName: null,
                checkedOutAt: null,
              }
            : g
        )
      );
      if (scanResult && returnedSet.has(scanResult.id)) {
        setScanResult({
          ...scanResult,
          status: "Available",
          assignedPersonId: null,
          assignedPersonName: null,
          checkedOutAt: null,
        });
      }
      setBulkReturnNotice({
        type: "success",
        text: `Returned ${res.returnedCount} checked-out garment${res.returnedCount === 1 ? "" : "s"} to Available.`,
      });
    } else {
      setBulkReturnNotice({
        type: "error",
        text: res.error || "Could not bulk-return checked-out garments.",
      });
    }
  };

  const missingCount = useMemo(
    () => castList.filter((c) => !c.height).length,
    [castList]
  );

  const filteredGarments = useMemo(() => {
    const base = onlyCheckedOut ? stillCheckedOutGarments : garments;
    const q = scanQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (g) =>
        g.sku.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q) ||
        g.binLocation.toLowerCase().includes(q) ||
        g.notes.toLowerCase().includes(q) ||
        (g.assignedPersonName || "").toLowerCase().includes(q)
    );
  }, [garments, stillCheckedOutGarments, onlyCheckedOut, scanQuery]);

  const printableGarments = useMemo(() => {
    if (selectedForPrint.size === 0) return filteredGarments;
    return garments.filter((g) => selectedForPrint.has(g.id));
  }, [garments, filteredGarments, selectedForPrint]);

  const handleExportCSV = () => {
    const headers = ["Name", "Role", "Height", "Chest", "Waist", "Hips", "Inseam", "Shoe Size"];
    const rows = castList.map((c) => [
      `"${c.name}"`,
      `"${c.role}"`,
      c.height || "MISSING",
      c.chest || "-",
      c.waist || "-",
      c.hips || "-",
      c.inseam || "-",
      c.shoeSize || "-",
    ]);

    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `${showTitle.replace(/\s+/g, "_")}_Costume_Pull_Sheet.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const startEditMeasurements = (actor: CastMeasurementItem) => {
    setEditingPersonId(actor.personId);
    setMeasureDraft({
      height: actor.height != null ? String(actor.height) : "",
      chest: actor.chest != null ? String(actor.chest) : "",
      waist: actor.waist != null ? String(actor.waist) : "",
      hips: actor.hips != null ? String(actor.hips) : "",
      inseam: actor.inseam != null ? String(actor.inseam) : "",
      shoeSize: actor.shoeSize != null ? String(actor.shoeSize) : "",
    });
  };

  const handleSaveMeasurements = async (personId: number) => {
    if (!tenant || !productionId) return;
    setSavingMeasure(true);
    const payload = {
      height: parseOptionalNum(measureDraft.height),
      chest: parseOptionalNum(measureDraft.chest),
      waist: parseOptionalNum(measureDraft.waist),
      hips: parseOptionalNum(measureDraft.hips),
      inseam: parseOptionalNum(measureDraft.inseam),
      shoeSize: parseOptionalNum(measureDraft.shoeSize),
    };
    const res = await saveActorMeasurements(tenant, productionId, personId, payload);
    setSavingMeasure(false);
    if (res.success) {
      setCastList((prev) =>
        prev.map((actor) =>
          actor.personId === personId
            ? { ...actor, ...payload, measuredAt: new Date().toISOString().split("T")[0] }
            : actor
        )
      );
      setEditingPersonId(null);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setGarmentError(null);
    try {
      const presignRes = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name, fileType: file.type, sizeBytes: file.size }),
      });
      const presign = await presignRes.json();
      if (!presignRes.ok || !presign.uploadUrl) {
        throw new Error(presign.error || "Could not prepare upload URL.");
      }

      const uploadRes = await fetch(presign.uploadUrl, {
        method: "PUT",
        headers: presign.headers || {
          "Content-Type": presign.contentType || file.type,
          "x-amz-acl": presign.acl || "private",
        },
        body: file,
      });
      if (!uploadRes.ok) throw new Error("Failed to upload photo to storage.");
      setPhotoUrl(presign.publicUrl);
    } catch (err: unknown) {
      setGarmentError(err instanceof Error && err.message ? err.message : "Photo upload failed.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleCreateGarment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !productionId) return;
    setSavingGarment(true);
    setGarmentError(null);
    const res = await createGarmentItem(tenant, productionId, {
      sku: skuInput.trim() || undefined,
      category,
      binLocation,
      photoUrl,
      chest: parseOptionalNum(chest),
      waist: parseOptionalNum(waist),
      hips: parseOptionalNum(hips),
      inseam: parseOptionalNum(inseam),
      shoeSize: parseOptionalNum(shoeSize),
      notes,
    });
    setSavingGarment(false);
    if (!res.success) {
      setGarmentError(res.error || "Failed to add garment.");
      return;
    }
    setGarments((prev) => [res.item, ...prev]);
    setSkuInput("");
    setBinLocation("");
    setNotes("");
    setChest("");
    setWaist("");
    setHips("");
    setInseam("");
    setShoeSize("");
    setPhotoUrl(null);
    setShowAddForm(false);
  };

  const handleDeleteGarment = async (garmentId: number) => {
    if (!tenant || !productionId) return;
    const res = await deleteGarmentItem(tenant, productionId, garmentId);
    if (res.success) {
      setGarments((prev) => prev.filter((g) => g.id !== garmentId));
      setSelectedForPrint((prev) => {
        const next = new Set(prev);
        next.delete(garmentId);
        return next;
      });
      if (scanResult?.id === garmentId) setScanResult(null);
    }
  };

  const runSkuLookup = async (rawCode: string) => {
    const clean = rawCode.trim();
    if (!tenant || !clean) return;
    setScanQuery(clean);
    setSearchingSku(true);
    setScanError(null);
    const res = await lookupGarmentBySku(tenant, clean);
    setSearchingSku(false);
    if (res.success) {
      setScanResult(res.item);
    } else {
      setScanResult(null);
      setScanError(res.error || "Garment not found.");
    }
  };

  const handleSkuLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    await runSkuLookup(scanQuery);
  };

  const handleCameraDecoded = (decodedText: string) => {
    setCameraScannerOpen(false);
    void runSkuLookup(decodedText);
  };

  const togglePrintSelection = (id: number) => {
    setSelectedForPrint((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return {
    activeTab,
    setActiveTab,
    castList,
    garments,
    missingCount,
    editingPersonId,
    setEditingPersonId,
    measureDraft,
    setMeasureDraft,
    savingMeasure,
    startEditMeasurements,
    handleSaveMeasurements,
    scanQuery,
    setScanQuery,
    scanResult,
    setScanResult,
    scanError,
    setScanError,
    searchingSku,
    cameraScannerOpen,
    setCameraScannerOpen,
    handleSkuLookup,
    handleCameraDecoded,
    costumeLoadOutProgress,
    stillCheckedOutGarments,
    onlyCheckedOut,
    setOnlyCheckedOut,
    confirmBulkReturn,
    setConfirmBulkReturn,
    bulkReturning,
    bulkReturnNotice,
    setBulkReturnNotice,
    handleBulkReturnShowGarments,
    checkingOutId,
    handleGarmentCheckout,
    showAddForm,
    setShowAddForm,
    category,
    setCategory,
    skuInput,
    setSkuInput,
    binLocation,
    setBinLocation,
    notes,
    setNotes,
    chest,
    setChest,
    waist,
    setWaist,
    hips,
    setHips,
    inseam,
    setInseam,
    shoeSize,
    setShoeSize,
    photoUrl,
    uploadingPhoto,
    savingGarment,
    garmentError,
    handlePhotoUpload,
    handleCreateGarment,
    handleDeleteGarment,
    selectedForPrint,
    togglePrintSelection,
    filteredGarments,
    printableGarments,
    handleExportCSV,
  };
}
