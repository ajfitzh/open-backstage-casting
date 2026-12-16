"use client";

import { X } from "lucide-react";
import {
  RENTAL_CUSTOMER_TYPES,
  RENTAL_DEPOSIT_TIERS,
  type RentalCustomerType,
  type RentalDepositTier,
} from "@/app/lib/rental-crm-helpers";
import type { FormState } from "../useRentalCustomersState";

interface CustomerContractModalProps {
  isOpen: boolean;
  isEditing: boolean;
  editingCustomerName?: string;
  form: FormState;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
  formError: string | null;
  isPending: boolean;
  onClose: () => void;
  onSave: (e: React.FormEvent) => void;
}

export default function CustomerContractModal({
  isOpen,
  isEditing,
  editingCustomerName,
  form,
  setForm,
  formError,
  isPending,
  onClose,
  onSave,
}: CustomerContractModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
          <h2 className="text-lg font-bold text-white">
            {isEditing
              ? `Edit ${editingCustomerName}`
              : "Add External Renter / Sister Theater"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {formError && (
          <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
            {formError}
          </div>
        )}

        <form onSubmit={onSave} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-300">
                Organization / Theater Name *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, name: e.target.value }))
                }
                placeholder="e.g. Lincoln High School Drama Dept."
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Customer Type
              </label>
              <select
                value={form.customerType}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    customerType: e.target.value as RentalCustomerType,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                {RENTAL_CUSTOMER_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Default Deposit Tier
              </label>
              <select
                value={form.depositTier}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    depositTier: e.target.value as RentalDepositTier,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                {RENTAL_DEPOSIT_TIERS.map((tier) => (
                  <option key={tier.value} value={tier.value}>
                    {tier.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Primary Contact Name
              </label>
              <input
                type="text"
                value={form.contactName}
                onChange={(e) =>
                  setForm((f) => ({ ...f, contactName: e.target.value }))
                }
                placeholder="Jane Doe"
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Contact Email
              </label>
              <input
                type="email"
                value={form.contactEmail}
                onChange={(e) =>
                  setForm((f) => ({ ...f, contactEmail: e.target.value }))
                }
                placeholder="drama@school.edu"
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Contact Phone
              </label>
              <input
                type="text"
                value={form.contactPhone}
                onChange={(e) =>
                  setForm((f) => ({ ...f, contactPhone: e.target.value }))
                }
                placeholder="(555) 234-5678"
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Billing Address
              </label>
              <input
                type="text"
                value={form.billingAddress}
                onChange={(e) =>
                  setForm((f) => ({ ...f, billingAddress: e.target.value }))
                }
                placeholder="123 Main St, Springfield, IL 62701"
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Tax Exempt Section */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
            <label className="flex items-center gap-2 text-sm font-medium text-zinc-200">
              <input
                type="checkbox"
                checked={form.taxExempt}
                onChange={(e) =>
                  setForm((f) => ({ ...f, taxExempt: e.target.checked }))
                }
                className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 accent-emerald-500"
              />
              Tax-Exempt Organization (501(c)(3) / Public School / Church)
            </label>

            {form.taxExempt && (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Tax-Exempt Certificate / EIN *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.taxExemptCert}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        taxExemptCert: e.target.value,
                      }))
                    }
                    placeholder="EX-99-1234567"
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Certificate Expiration (optional)
                  </label>
                  <input
                    type="date"
                    value={form.taxExemptExpires}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        taxExemptExpires: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Account Hold / Do Not Rent */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
            <label className="flex items-center gap-2 text-sm font-medium text-rose-200">
              <input
                type="checkbox"
                checked={form.doNotRent}
                onChange={(e) =>
                  setForm((f) => ({ ...f, doNotRent: e.target.checked }))
                }
                className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 accent-rose-500"
              />
              Flag Account as &ldquo;Do Not Rent&rdquo;
            </label>
            {form.doNotRent && (
              <div className="mt-3">
                <label className="block text-xs font-medium text-zinc-300">
                  Reason / Hold Note
                </label>
                <input
                  type="text"
                  value={form.standingReason}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      standingReason: e.target.value,
                    }))
                  }
                  placeholder="e.g. Unpaid damage invoice from Fall 2025 rental"
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-rose-500 focus:outline-none"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">
              Internal Notes
            </label>
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) =>
                setForm((f) => ({ ...f, notes: e.target.value }))
              }
              placeholder="Loading dock hours, reciprocal sister-theater terms, preferred pickup contact..."
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-zinc-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {isPending
                ? "Saving..."
                : isEditing
                  ? "Save Changes"
                  : "Create Renter"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
