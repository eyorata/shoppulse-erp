"use client";

import React, { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { compressProductImage } from "@/lib/image";
import { AlertTriangle, Camera, ChevronDown, ChevronUp, Plus, X } from "lucide-react";

interface QuickAddProps {
  open: boolean;
  onClose: () => void;
  onSaved: (created?: any) => void;
}

export default function QuickAddItemModal({ open, onClose, onSaved }: QuickAddProps) {
  const [name, setName] = useState("");
  const [baseUnit, setBaseUnit] = useState("piece");
  const [sellPrice, setSellPrice] = useState("");
  const [currentStock, setCurrentStock] = useState("0");

  // More details
  const [showMore, setShowMore] = useState(false);
  const [category, setCategory] = useState("General");
  const [costPrice, setCostPrice] = useState("");
  const [barcode, setBarcode] = useState("");
  const [reorderLevel, setReorderLevel] = useState("5");
  const [expiryDate, setExpiryDate] = useState("");
  const [brand, setBrand] = useState("");
  const [imageUrl, setImageUrl] = useState("");

  // Pick-lists + inline creation
  const [categories, setCategories] = useState<string[]>(["General", "Grains & Flour", "Cooking Oils"]);
  const [units, setUnits] = useState<string[]>(["piece", "kg", "liter", "pack"]);
  const [newCatMode, setNewCatMode] = useState(false);
  const [newCatVal, setNewCatVal] = useState("");
  const [newUnitMode, setNewUnitMode] = useState(false);
  const [newUnitVal, setNewUnitVal] = useState("");

  const [dupWarning, setDupWarning] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (!open) return;
    apiFetch("/products/meta")
      .then((meta) => {
        if (meta.categories?.length) setCategories(meta.categories);
        if (meta.units?.length) setUnits(meta.units);
      })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open || (!name.trim() && !barcode.trim())) {
      setDupWarning("");
      return;
    }
    const t = setTimeout(() => {
      const q = new URLSearchParams();
      if (name.trim()) q.set("name", name.trim());
      if (barcode.trim()) q.set("barcode", barcode.trim());
      apiFetch(`/products/check-duplicate?${q.toString()}`)
        .then((res) => {
          if (res.duplicate_name && res.duplicate_barcode) {
            setDupWarning("An item with this name and barcode already exists!");
          } else if (res.duplicate_name) {
            setDupWarning("An item with this exact name already exists.");
          } else if (res.duplicate_barcode) {
            setDupWarning("An item with this barcode already exists.");
          } else {
            setDupWarning("");
          }
        })
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [name, barcode, open]);

  if (!open) return null;

  const resetForm = () => {
    setName("");
    setSellPrice("");
    setCurrentStock("0");
    setCostPrice("");
    setBarcode("");
    setExpiryDate("");
    setBrand("");
    setImageUrl("");
    setDupWarning("");
    setError("");
  };

  const submitItem = async (addAnother: boolean) => {
    if (!name.trim() || !sellPrice) {
      setError("Name and Selling Price are required.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      const sp = Number(sellPrice);
      const cp = costPrice ? Number(costPrice) : Number((sp * 0.8).toFixed(2));
      const attrs: Record<string, any> = {};
      if (expiryDate) attrs.expiry_date = expiryDate;
      if (brand) attrs.brand = brand;

      const created = await apiFetch("/products", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          category,
          base_unit: baseUnit,
          cost_price: cp,
          sell_price: sp,
          current_stock: Number(currentStock || 0),
          reorder_level: Number(reorderLevel || 5),
          barcode: barcode.trim(),
          image_url: imageUrl.trim(),
          custom_attributes: attrs,
        }),
      });
      onSaved(created);
      if (addAnother) {
        resetForm();
        setToast(`Added "${created.name}". Ready for next item!`);
        setTimeout(() => setToast(""), 2500);
      } else {
        resetForm();
        onClose();
      }
    } catch (err: any) {
      setError(err.message || "Could not save item");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto text-xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">Quick Add Item</h3>
            <p className="text-slate-500">Enter 4 essentials — add extra details only if needed.</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>

        {toast && <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800">{toast}</div>}
        {error && <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700">{error}</div>}
        {dupWarning && (
          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>{dupWarning}</span>
          </div>
        )}

        {/* 4 Required Fields */}
        <div className="space-y-3">
          <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            {imageUrl ? (
              <img src={imageUrl} alt="Item preview" className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0" />
            ) : (
              <div className="w-12 h-12 rounded-lg bg-indigo-50 border border-dashed border-indigo-200 flex items-center justify-center text-indigo-400 shrink-0">
                <Camera className="w-5 h-5" />
              </div>
            )}
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer">
                  <Camera className="w-3.5 h-3.5 text-indigo-600" />
                  Upload Photo
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        const compressed = await compressProductImage(file);
                        setImageUrl(compressed);
                      } catch (err: any) {
                        setError(err.message || "Could not process image");
                      }
                    }}
                  />
                </label>
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => setImageUrl("")}
                    className="text-[11px] text-red-600 hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>
              <input
                type="url"
                value={imageUrl.startsWith("data:") ? "" : imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="Or paste image link (optional)"
                className="w-full bg-white border border-slate-200 rounded-md px-2 py-1 text-[11px]"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">1. Item Name *</label>
            <input
              autoFocus
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Sunflower Oil 1L"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">2. Unit *</label>
              {newUnitMode ? (
                <div className="flex gap-1">
                  <input
                    value={newUnitVal}
                    onChange={(e) => setNewUnitVal(e.target.value)}
                    placeholder="e.g., bottle"
                    className="w-full border rounded-lg px-2 py-2"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (newUnitVal.trim()) {
                        setUnits((prev) => Array.from(new Set([...prev, newUnitVal.trim()])));
                        setBaseUnit(newUnitVal.trim());
                      }
                      setNewUnitMode(false);
                      setNewUnitVal("");
                    }}
                    className="px-2 rounded-lg bg-indigo-600 text-white font-semibold"
                  >
                    OK
                  </button>
                </div>
              ) : (
                <select
                  value={baseUnit}
                  onChange={(e) => {
                    if (e.target.value === "__new__") setNewUnitMode(true);
                    else setBaseUnit(e.target.value);
                  }}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-sm"
                >
                  {units.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                  <option value="__new__">+ New unit...</option>
                </select>
              )}
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">3. Selling Price *</label>
              <input
                type="number"
                step="0.01"
                required
                value={sellPrice}
                onChange={(e) => setSellPrice(e.target.value)}
                placeholder="285"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm tabular-nums"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">4. Starting Stock *</label>
              <input
                type="number"
                step="0.01"
                required
                value={currentStock}
                onChange={(e) => setCurrentStock(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* Collapsible More Details */}
        <button
          type="button"
          onClick={() => setShowMore(!showMore)}
          className="flex items-center gap-1.5 text-indigo-600 font-semibold hover:text-indigo-700"
        >
          {showMore ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          {showMore ? "Hide more details" : "More details (cost price, category, barcode, expiry, brand)"}
        </button>

        {showMore && (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-600 mb-1">Category</label>
                {newCatMode ? (
                  <div className="flex gap-1">
                    <input
                      value={newCatVal}
                      onChange={(e) => setNewCatVal(e.target.value)}
                      placeholder="New category"
                      className="w-full border rounded-lg px-2 py-1.5"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (newCatVal.trim()) {
                          setCategories((prev) => Array.from(new Set([...prev, newCatVal.trim()])));
                          setCategory(newCatVal.trim());
                        }
                        setNewCatMode(false);
                        setNewCatVal("");
                      }}
                      className="px-2 rounded-lg bg-indigo-600 text-white font-semibold"
                    >
                      OK
                    </button>
                  </div>
                ) : (
                  <select
                    value={category}
                    onChange={(e) => {
                      if (e.target.value === "__new__") setNewCatMode(true);
                      else setCategory(e.target.value);
                    }}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                    <option value="__new__">+ New category...</option>
                  </select>
                )}
              </div>

              <div>
                <label className="block text-slate-600 mb-1">Cost Price</label>
                <input
                  type="number"
                  step="0.01"
                  value={costPrice}
                  onChange={(e) => setCostPrice(e.target.value)}
                  placeholder="Optional"
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-600 mb-1">Barcode / SKU</label>
                <input
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="Scan or type"
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Reorder Alert Level</label>
                <input
                  type="number"
                  value={reorderLevel}
                  onChange={(e) => setReorderLevel(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-600 mb-1">Expiry Date</label>
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Brand</label>
                <input
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="e.g., SunGold"
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                />
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-slate-600 font-semibold hover:bg-slate-100">
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => submitItem(true)}
            className="px-4 py-2 rounded-lg border border-indigo-600 text-indigo-700 font-semibold hover:bg-indigo-50 flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Save & Add Another
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => submitItem(false)}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
          >
            {saving ? "Saving..." : "Save Item"}
          </button>
        </div>
      </div>
    </div>
  );
}
