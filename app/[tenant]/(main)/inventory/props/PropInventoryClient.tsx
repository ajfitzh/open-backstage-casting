"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import {
  ArrowLeft,
  Box,
  CheckCircle2,
  DollarSign,
  Download,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Search,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import {
  PROP_CATEGORY_META,
  PROP_CONDITION_META,
  PROP_INVENTORY_CATEGORIES,
  PROP_INVENTORY_CONDITIONS,
  computePropInventorySummary,
  exportPropInventoryCsv,
  filterPropInventory,
  formatCurrencyCents,
  type PropInventoryCategory,
  type PropInventoryCondition,
  type PropInventoryItemDto,
} from "@/app/lib/prop-inventory-helpers";
import {
  createPropInventoryItemAction,
  deletePropInventoryItemAction,
  updatePropInventoryItemAction,
} from "@/app/actions/rentals";

interface PropInventoryClientProps {
  tenant: string;
  initialItems: PropInventoryItemDto[];
  initialHighlightId: number | null;
}

export default function PropInventoryClient({
  tenant,
  initialItems,
  initialHighlightId,
}: PropInventoryClientProps) {
  const [items, setItems] = useState<PropInventoryItemDto[]>(initialItems);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | PropInventoryCategory>("all");
  const [conditionFilter, setConditionFilter] = useState<"all" | PropInventoryCondition>("all");
  const [rentalOnly, setRentalOnly] = useState(false);

  // Selected IDs for QR Label Printing
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrDataUrls, setQrDataUrls] = useState<Record<number, string>>({});

  // Add / Edit Modal state
  const [editingItem, setEditingItem] = useState<PropInventoryItemDto | null>(() =>
    initialHighlightId
      ? initialItems.find((i) => i.id === initialHighlightId) ?? null
      : null
  );
  const [editorOpen, setEditorOpen] = useState(Boolean(initialHighlightId && initialItems.some((i) => i.id === initialHighlightId)));
  const [name, setName] = useState(editingItem?.name ?? "");
  const [sku, setSku] = useState(editingItem?.sku ?? "");
  const [category, setCategory] = useState<PropInventoryCategory>(
    editingItem?.category ?? "prop"
  );
  const [condition, setCondition] = useState<PropInventoryCondition>(
    editingItem?.condition ?? "good"
  );
  const [binLocation, setBinLocation] = useState(editingItem?.binLocation ?? "");
  const [quantityTotal, setQuantityTotal] = useState(
    String(editingItem?.quantityTotal ?? 1)
  );
  const [replacementDollars, setReplacementDollars] = useState(
    editingItem?.replacementValueCents != null
      ? (editingItem.replacementValueCents / 100).toFixed(2)
      : ""
  );
  const [rentalEligible, setRentalEligible] = useState(
    editingItem?.rentalEligible ?? true
  );
  const [notes, setNotes] = useState(editingItem?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredItems = useMemo(
    () =>
      filterPropInventory(items, {
        query,
        category: categoryFilter,
        condition: conditionFilter,
        rentalOnly,
      }),
    [items, query, categoryFilter, conditionFilter, rentalOnly]
  );

  const summary = useMemo(() => computePropInventorySummary(items), [items]);

  const selectedItems = useMemo(() => {
    if (selectedIds.size === 0) return filteredItems;
    return items.filter((i) => selectedIds.has(i.id));
  }, [items, filteredItems, selectedIds]);

  // Generate QR data URLs whenever Print QR Labels modal opens
  useEffect(() => {
    if (!qrModalOpen) return;
    let active = true;
    const origin = typeof window !== "undefined" ? window.location.origin : "";

    Promise.all(
      selectedItems.map(async (item) => {
        const url = item.qrCodeValue.startsWith("http")
          ? item.qrCodeValue
          : `${origin}${item.qrCodeValue}`;
        const dataUrl = await QRCode.toDataURL(url, {
          width: 180,
          margin: 1,
          color: { dark: "#09090b", light: "#ffffff" },
        });
        return [item.id, dataUrl] as const;
      })
    )
      .then((entries) => {
        if (!active) return;
        const map: Record<number, string> = {};
        for (const [id, dataUrl] of entries) {
          map[id] = dataUrl;
        }
        setQrDataUrls(map);
      })
      .catch(() => {
        // Ignore QR generation errors
      });

    return () => {
      active = false;
    };
  }, [qrModalOpen, selectedItems]);

  const openCreateModal = () => {
    setEditingItem(null);
    setName("");
    setSku("");
    setCategory("prop");
    setCondition("good");
    setBinLocation("");
    setQuantityTotal("1");
    setReplacementDollars("");
    setRentalEligible(true);
    setNotes("");
    setErrorMsg(null);
    setEditorOpen(true);
  };

  const openEditModal = (item: PropInventoryItemDto) => {
    setEditingItem(item);
    setName(item.name);
    setSku(item.sku);
    setCategory(item.category);
    setCondition(item.condition);
    setBinLocation(item.binLocation);
    setQuantityTotal(String(item.quantityTotal));
    setReplacementDollars(
      item.replacementValueCents != null
        ? (item.replacementValueCents / 100).toFixed(2)
        : ""
    );
    setRentalEligible(item.rentalEligible);
    setNotes(item.notes);
    setErrorMsg(null);
    setEditorOpen(true);
  };

  const handleSaveItem = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setErrorMsg(null);

    const parsedDollars = replacementDollars.trim()
      ? Number(replacementDollars.trim())
      : null;
    const replacementValueCents =
      parsedDollars !== null && Number.isFinite(parsedDollars) && parsedDollars >= 0
        ? Math.round(parsedDollars * 100)
        : null;

    try {
      if (editingItem) {
        const res = await updatePropInventoryItemAction({
          tenant,
          itemId: editingItem.id,
          name: name.trim(),
          sku: sku.trim() || editingItem.sku,
          category,
          condition,
          binLocation: binLocation.trim(),
          quantityTotal: Math.max(1, Number(quantityTotal) || 1),
          replacementValueCents,
          rentalEligible,
          notes: notes.trim(),
        });
        if (!res.success || !res.item) {
          setErrorMsg(res.error || "Failed to update item.");
          return;
        }
        setItems((prev) =>
          prev.map((i) => (i.id === res.item!.id ? res.item! : i))
        );
      } else {
        const res = await createPropInventoryItemAction({
          tenant,
          name: name.trim(),
          sku: sku.trim(),
          category,
          condition,
          binLocation: binLocation.trim(),
          quantityTotal: Math.max(1, Number(quantityTotal) || 1),
          replacementValueCents,
          rentalEligible,
          notes: notes.trim(),
        });
        if (!res.success || !res.item) {
          setErrorMsg(res.error || "Failed to create item.");
          return;
        }
        setItems((prev) => [res.item!, ...prev]);
      }
      setEditorOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteItem = async (item: PropInventoryItemDto) => {
    if (!window.confirm(`Delete "${item.name}" (${item.sku}) from inventory?`)) {
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await deletePropInventoryItemAction({
        tenant,
        itemId: item.id,
      });
      if (!res.success) {
        setErrorMsg(res.error || "Failed to delete item.");
        return;
      }
      setItems((prev) => prev.filter((i) => i.id !== item.id));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
      setEditorOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExportCsv = () => {
    const csv = exportPropInventoryCsv(filteredItems);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${tenant}-prop-tech-inventory.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-white p-4 sm:p-6 pb-20">
      <div className={`max-w-7xl mx-auto space-y-5 ${qrModalOpen ? "print:hidden" : ""}`}>
        {/* Header */}
        <header className="bg-zinc-900/90 border border-white/10 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold text-zinc-400">
              <Link
                href={`/${tenant}`}
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
              >
                <ArrowLeft size={14} />
                Dashboard
              </Link>
              <span className="text-zinc-700">•</span>
              <span className="text-zinc-300">Inventory &amp; Rentals</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-black uppercase tracking-wider text-zinc-950 transition-colors"
              >
                <Plus size={13} />
                Add Asset
              </button>

              <button
                type="button"
                onClick={() => setQrModalOpen(true)}
                disabled={filteredItems.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-zinc-200 disabled:opacity-40"
              >
                <QrCode size={13} />
                Print QR Labels ({selectedIds.size > 0 ? selectedIds.size : filteredItems.length})
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredItems.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-zinc-200 disabled:opacity-40"
              >
                <Download size={13} />
                Export CSV
              </button>
            </div>
          </div>

          <div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Prop &amp; Tech Inventory Catalog
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 mt-1">
              Track props, set pieces, furniture, lighting, and AV gear with SKU tags, condition status, replacement values, and printable QR labels.
            </p>
          </div>
        </header>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-zinc-900/80 border border-white/10 p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span className="font-bold uppercase tracking-wider">Total Items</span>
              <Box size={15} />
            </div>
            <p className="text-2xl font-black text-white mt-1">
              {summary.totalItems}{" "}
              <span className="text-xs font-mono text-zinc-400">
                ({summary.totalUnits} units)
              </span>
            </p>
          </div>

          <div className="rounded-2xl bg-emerald-950/35 border border-emerald-500/30 p-4">
            <div className="flex items-center justify-between text-xs text-emerald-300">
              <span className="font-bold uppercase tracking-wider">Rental-Ready</span>
              <CheckCircle2 size={15} />
            </div>
            <p className="text-2xl font-black text-emerald-200 mt-1">
              {summary.rentalReadyCount}
            </p>
          </div>

          <div className="rounded-2xl bg-rose-950/35 border border-rose-500/30 p-4">
            <div className="flex items-center justify-between text-xs text-rose-300">
              <span className="font-bold uppercase tracking-wider">Needs Repair</span>
              <Wrench size={15} />
            </div>
            <p className="text-2xl font-black text-rose-200 mt-1">
              {summary.needsRepairCount}
            </p>
          </div>

          <div className="rounded-2xl bg-zinc-900/80 border border-white/10 p-4">
            <div className="flex items-center justify-between text-xs text-amber-300">
              <span className="font-bold uppercase tracking-wider">Replacement Value</span>
              <DollarSign size={15} />
            </div>
            <p className="text-2xl font-black text-white mt-1">
              {formatCurrencyCents(summary.totalReplacementValueCents)}
            </p>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="bg-zinc-900/70 border border-white/10 rounded-3xl p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search size={14} className="absolute left-3.5 top-2.5 text-zinc-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by SKU, item name, storage bay, or notes..."
                className="w-full rounded-xl bg-zinc-950 border border-white/15 pl-9 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-400/50"
              />
            </div>

            <select
              value={conditionFilter}
              onChange={(e) =>
                setConditionFilter(e.target.value as "all" | PropInventoryCondition)
              }
              aria-label="Filter by condition"
              className="rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs font-semibold text-white"
            >
              <option value="all">All Conditions</option>
              {PROP_INVENTORY_CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {PROP_CONDITION_META[c].label}
                </option>
              ))}
            </select>

            <button
              type="button"
              aria-pressed={rentalOnly}
              onClick={() => setRentalOnly((prev) => !prev)}
              className={`px-3 py-2 rounded-xl border text-xs font-black uppercase tracking-wider transition-colors ${
                rentalOnly
                  ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                  : "bg-zinc-950 border-white/10 text-zinc-300 hover:text-white"
              }`}
            >
              Rental-Eligible Only
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCategoryFilter("all")}
              className={`px-3 py-1 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-colors ${
                categoryFilter === "all"
                  ? "bg-white text-zinc-950 border-white"
                  : "bg-zinc-950 border-white/10 text-zinc-400 hover:text-white"
              }`}
            >
              All Categories
            </button>
            {PROP_INVENTORY_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-colors ${
                  categoryFilter === cat
                    ? "bg-amber-500 text-zinc-950 border-amber-400"
                    : "bg-zinc-950 border-white/10 text-zinc-400 hover:text-white"
                }`}
              >
                {PROP_CATEGORY_META[cat].label}
              </button>
            ))}
          </div>
        </div>

        {/* Catalog Table */}
        <section className="bg-zinc-900/80 border border-white/10 rounded-3xl overflow-hidden">
          {filteredItems.length === 0 ? (
            <div className="p-12 text-center text-sm text-zinc-400">
              No prop or tech assets match your filters. Click <strong>Add Asset</strong> to start your catalog.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/10 bg-zinc-950/60 text-[10px] font-black uppercase tracking-widest text-zinc-400">
                    <th className="py-3 px-4 w-10">QR</th>
                    <th className="py-3 px-4">SKU / Asset</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Condition</th>
                    <th className="py-3 px-4">Storage Location</th>
                    <th className="py-3 px-4 text-right">Qty</th>
                    <th className="py-3 px-4 text-right">Value</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-xs">
                  {filteredItems.map((item) => {
                    const condMeta = PROP_CONDITION_META[item.condition];
                    const selected = selectedIds.has(item.id);
                    return (
                      <tr
                        key={item.id}
                        className={`hover:bg-white/[0.02] ${
                          selected ? "bg-amber-500/[0.05]" : ""
                        }`}
                      >
                        <td className="py-3 px-4">
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => toggleSelect(item.id)}
                            aria-label={`Select ${item.name} for QR labels`}
                            className="h-4 w-4 accent-amber-500 rounded"
                          />
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-bold text-white text-sm">{item.name}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="font-mono text-[11px] text-amber-300">
                              {item.sku}
                            </span>
                            {item.rentalEligible && (
                              <span className="px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 text-[9px] font-black uppercase">
                                Rentable
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-zinc-300 font-semibold">
                          {PROP_CATEGORY_META[item.category].label}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-lg border text-[10px] font-black uppercase tracking-wider ${condMeta.badgeClass}`}
                          >
                            {condMeta.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-zinc-300">
                          {item.binLocation || "—"}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-zinc-200">
                          {item.quantityTotal}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-zinc-300">
                          {item.replacementValueCents != null
                            ? formatCurrencyCents(item.replacementValueCents)
                            : "—"}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold transition-colors"
                          >
                            <Pencil size={12} />
                            Edit
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Add / Edit Item Modal */}
      {editorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingItem ? "Edit Inventory Asset" : "Add Inventory Asset"}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setEditorOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-3xl bg-zinc-900 border border-white/15 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-zinc-950/60">
              <h2 className="text-sm font-black text-white">
                {editingItem ? `Edit Asset — ${editingItem.sku}` : "Add Prop / Tech Asset"}
              </h2>
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditorOpen(false)}
                className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400">
                    Item Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Shure QLXD Handheld Mic"
                    className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400">
                    SKU (Auto if blank)
                  </label>
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="PROP-0001"
                    className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as PropInventoryCategory)}
                    className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
                  >
                    {PROP_INVENTORY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {PROP_CATEGORY_META[c].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400">
                    Condition
                  </label>
                  <select
                    value={condition}
                    onChange={(e) =>
                      setCondition(e.target.value as PropInventoryCondition)
                    }
                    className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
                  >
                    {PROP_INVENTORY_CONDITIONS.map((c) => (
                      <option key={c} value={c}>
                        {PROP_CONDITION_META[c].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400">
                    Storage Location
                  </label>
                  <input
                    type="text"
                    value={binLocation}
                    onChange={(e) => setBinLocation(e.target.value)}
                    placeholder="Prop Loft Shelf B"
                    className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400">
                    Quantity
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={quantityTotal}
                    onChange={(e) => setQuantityTotal(e.target.value)}
                    className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs font-mono text-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400">
                    Replacement ($)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    value={replacementDollars}
                    onChange={(e) => setReplacementDollars(e.target.value)}
                    placeholder="150.00"
                    className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between rounded-xl bg-zinc-950/70 border border-white/10 px-3.5 py-2.5 cursor-pointer">
                <span className="text-xs font-bold text-zinc-200">
                  Eligible for External Sister-Theater Rentals
                </span>
                <input
                  type="checkbox"
                  checked={rentalEligible}
                  onChange={(e) => setRentalEligible(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500 rounded"
                />
              </label>

              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Maintenance notes, dimensions, or accessories included..."
                className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
              />

              {errorMsg && (
                <p className="rounded-xl bg-red-500/15 border border-red-500/35 px-3 py-2 text-xs text-red-200">
                  {errorMsg}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                {editingItem ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleDeleteItem(editingItem)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-xs font-bold text-red-300"
                  >
                    <Trash2 size={13} />
                    Delete
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setEditorOpen(false)}
                    className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || !name.trim()}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-black uppercase tracking-wider text-zinc-950 disabled:opacity-40"
                  >
                    {saving ? "Saving..." : editingItem ? "Save Changes" : "Add Asset"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable QR Asset Label Sheet Modal */}
      {qrModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Printable QR Asset Label Sheet"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 print:static print:bg-white print:p-0"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQrModalOpen(false);
          }}
        >
          <div className="w-full max-w-4xl max-h-[90vh] rounded-3xl bg-zinc-900 border border-white/15 shadow-2xl flex flex-col overflow-hidden print:max-h-none print:border-none print:shadow-none print:bg-white">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-zinc-950/70 print:hidden">
              <div className="flex items-center gap-2">
                <QrCode size={16} className="text-amber-400" />
                <h2 className="text-sm font-black text-white">
                  QR Asset Label Sheet ({selectedItems.length} labels)
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-black uppercase tracking-wider text-zinc-950"
                >
                  <Printer size={13} />
                  Print Sheet
                </button>
                <button
                  type="button"
                  onClick={() => setQrModalOpen(false)}
                  className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-3 print:grid-cols-3 print:gap-2 print:p-2">
              {selectedItems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl bg-white text-zinc-950 p-3 border border-zinc-300 flex items-center gap-3 break-inside-avoid"
                >
                  {qrDataUrls[item.id] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={qrDataUrls[item.id]}
                      alt={`QR for ${item.sku}`}
                      className="w-16 h-16 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 bg-zinc-100 rounded shrink-0" />
                  )}

                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-black font-mono tracking-wider">
                      {item.sku}
                    </p>
                    <p className="text-xs font-bold leading-tight line-clamp-2">
                      {item.name}
                    </p>
                    <p className="text-[10px] text-zinc-600 uppercase font-semibold">
                      {PROP_CATEGORY_META[item.category].label}
                    </p>
                    {item.binLocation && (
                      <p className="text-[10px] text-zinc-700 truncate">
                        Loc: {item.binLocation}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
