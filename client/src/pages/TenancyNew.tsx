import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import { api, ApiClientError } from "../lib/api";
import { rupeesToPaise, formatINR } from "../lib/format";
import type { CreateTenancyResponse } from "../lib/types";
import { AlertTriangle, Home, Calendar, IndianRupee, User } from "lucide-react";

export default function TenancyNew() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [propertyLabel, setPropertyLabel] = useState("");
  const [address, setAddress] = useState("");
  const [deposit, setDeposit] = useState("");
  const [moveInDate, setMoveInDate] = useState("");
  const [moveOutDate, setMoveOutDate] = useState("");
  const [side, setSide] = useState<"owner" | "tenant">("owner");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const depositPaise = rupeesToPaise(deposit);
  const depositValid = Number.isFinite(depositPaise) && depositPaise >= 0;

  const canProceedStep1 = propertyLabel.trim().length > 0;
  const canProceedStep2 = depositValid && moveInDate;
  const canSubmit = canProceedStep1 && canProceedStep2;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!propertyLabel.trim()) {
      setError("Please enter a property name");
      return;
    }
    if (!depositValid) {
      setError("Enter a valid deposit amount");
      return;
    }
    if (!moveInDate) {
      setError("Please enter a move-in date");
      return;
    }
    setBusy(true);
    try {
      const data = await api<CreateTenancyResponse>("/tenancies", {
        method: "POST",
        body: {
          propertyLabel,
          address: address || undefined,
          depositPaise,
          moveInDate,
          expectedMoveOutDate: moveOutDate || undefined,
          side,
        },
      });
      if (data.inviteUrl) {
        sessionStorage.setItem(`rp_invite_url_${data.tenancy.id}`, data.inviteUrl);
      }
      navigate(`/tenancies/${data.tenancy.id}/invite`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not create tenancy");
      setBusy(false);
    }
  };

  const steps = [
    { num: 1, label: "Property", icon: Home },
    { num: 2, label: "Details", icon: Calendar },
    { num: 3, label: "Review", icon: User },
  ];

  return (
    <InnerPageShell
      title="New tenancy"
      subtitle="Record the agreed deposit and dates. You'll get a private invite link for the other person."
      hasUnsavedChanges={Boolean(propertyLabel || deposit || moveInDate)}
    >
      <div className="max-w-3xl">
        {/* Stepper */}
        <div className="flex items-center gap-4 mb-8">
          {steps.map((s, idx) => (
            <div key={s.num} className="flex items-center gap-3 flex-1">
              <motion.div
                animate={{ scale: step === s.num ? 1.1 : 1 }}
                className={`w-10 h-10 rounded-full grid place-items-center font-bold transition-all ${
                  step > s.num
                    ? "bg-teal text-white"
                    : step === s.num
                    ? "bg-navy text-gold"
                    : "bg-navy/10 text-navy-soft"
                }`}
              >
                {step > s.num ? "✓" : s.num}
              </motion.div>
              <div className="hidden sm:block">
                <p className={`text-sm font-semibold ${step >= s.num ? "text-navy" : "text-navy-soft/60"}`}>{s.label}</p>
              </div>
              {idx < steps.length - 1 && (
                <div className={`flex-1 h-0.5 rounded ${step > s.num ? "bg-teal" : "bg-navy/10"}`} />
              )}
            </div>
          ))}
        </div>

        <form onSubmit={onSubmit} noValidate>
          <AnimatePresence mode="wait">
            {/* Step 1: Property */}
            {step === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.2 }}
              >
                <Card className="p-8">
                  <h2 className="font-display font-semibold text-xl text-navy mb-6">Property details</h2>
                  <div className="space-y-5">
                    <div>
                      <label className="block text-sm font-semibold text-navy mb-1.5" htmlFor="property">
                        Property name
                      </label>
                      <input
                        id="property"
                        placeholder="e.g. Flat 402, Sunrise Apartments"
                        value={propertyLabel}
                        onChange={(e) => setPropertyLabel(e.target.value)}
                        className="w-full rounded-xl border border-navy/15 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-navy mb-1.5" htmlFor="address">
                        Address <span className="text-navy-soft/60 font-normal">(optional)</span>
                      </label>
                      <input
                        id="address"
                        placeholder="Street, city"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        className="w-full rounded-xl border border-navy/15 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal transition-all"
                      />
                      <p className="text-xs text-navy-soft/70 mt-1.5 flex items-center gap-1">
                        <AlertTriangle size={12} className="text-gold" />
                        Never enter ID numbers, Aadhaar, or bank details.
                      </p>
                    </div>
                  </div>
                </Card>

                <div className="flex justify-end mt-6">
                  <Button onClick={() => setStep(2)} disabled={!canProceedStep1}>
                    Next: Details
                  </Button>
                </div>
              </motion.div>
            )}

            {/* Step 2: Details */}
            {step === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.2 }}
              >
                <Card className="p-8">
                  <h2 className="font-display font-semibold text-xl text-navy mb-6">Tenancy details</h2>
                  <div className="space-y-5">
                    <div>
                      <label className="block text-sm font-semibold text-navy mb-1.5" htmlFor="deposit">
                        Deposit amount (₹)
                      </label>
                      <input
                        id="deposit"
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="e.g. 50000"
                        value={deposit}
                        onChange={(e) => setDeposit(e.target.value)}
                        className="w-full rounded-xl border border-navy/15 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal transition-all"
                      />
                      <p className="text-xs text-navy-soft/70 mt-1.5">
                        Stored securely as whole paise — we never move money.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-navy mb-1.5" htmlFor="moveIn">
                          Move-in date
                        </label>
                        <input
                          id="moveIn"
                          type="date"
                          value={moveInDate}
                          onChange={(e) => setMoveInDate(e.target.value)}
                          className="w-full rounded-xl border border-navy/15 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal transition-all"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-navy mb-1.5" htmlFor="moveOut">
                          Expected move-out <span className="text-navy-soft/60 font-normal">(optional)</span>
                        </label>
                        <input
                          id="moveOut"
                          type="date"
                          min={moveInDate || undefined}
                          value={moveOutDate}
                          onChange={(e) => setMoveOutDate(e.target.value)}
                          className="w-full rounded-xl border border-navy/15 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal transition-all"
                        />
                      </div>
                    </div>

                    <fieldset>
                      <legend className="block text-sm font-semibold text-navy mb-2">I am the…</legend>
                      <div className="grid grid-cols-2 gap-3">
                        {(["owner", "tenant"] as const).map((s) => (
                          <motion.label
                            key={s}
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            className={`cursor-pointer rounded-xl border-2 px-4 py-4 text-center text-sm font-semibold capitalize transition-all ${
                              side === s
                                ? "border-teal bg-teal-soft text-teal shadow-sm"
                                : "border-navy/15 text-navy-soft hover:border-navy/30"
                            }`}
                          >
                            <input
                              type="radio"
                              name="side"
                              value={s}
                              checked={side === s}
                              onChange={() => setSide(s)}
                              className="sr-only"
                            />
                            {s}
                          </motion.label>
                        ))}
                      </div>
                    </fieldset>
                  </div>
                </Card>

                <div className="flex justify-between mt-6">
                  <Button variant="secondary" onClick={() => setStep(1)}>
                    Back
                  </Button>
                  <Button onClick={() => setStep(3)} disabled={!canProceedStep2}>
                    Next: Review
                  </Button>
                </div>
              </motion.div>
            )}

            {/* Step 3: Review & Submit */}
            {step === 3 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.2 }}
              >
                <Card className="p-8">
                  <h2 className="font-display font-semibold text-xl text-navy mb-6">Review & create</h2>

                  {error && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="text-sm text-coral bg-coral-soft border border-coral/20 rounded-lg px-4 py-3 mb-6"
                    >
                      {error}
                    </motion.div>
                  )}

                  {/* Live summary */}
                  <div className="bg-bg rounded-xl p-5 space-y-3 mb-6">
                    <div className="flex items-center gap-3">
                      <Home size={18} className="text-teal" />
                      <div>
                        <p className="text-xs text-navy-soft/70">Property</p>
                        <p className="font-semibold text-navy">{propertyLabel}</p>
                        {address && <p className="text-xs text-navy-soft">{address}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <IndianRupee size={18} className="text-teal" />
                      <div>
                        <p className="text-xs text-navy-soft/70">Deposit</p>
                        <p className="font-semibold text-navy">{depositValid ? formatINR(depositPaise) : "—"}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Calendar size={18} className="text-teal" />
                      <div>
                        <p className="text-xs text-navy-soft/70">Dates</p>
                        <p className="font-semibold text-navy">
                          {moveInDate} {moveOutDate && `→ ${moveOutDate}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <User size={18} className="text-teal" />
                      <div>
                        <p className="text-xs text-navy-soft/70">You are the</p>
                        <p className="font-semibold text-navy capitalize">{side}</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-2 text-xs text-navy-soft bg-bg rounded-xl px-4 py-3 mb-6">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5 text-gold" />
                    RentProof records evidence and tracks disputes. It is not legal advice and never transfers money.
                  </div>
                </Card>

                <div className="flex justify-between mt-6">
                  <Button variant="secondary" onClick={() => setStep(2)}>
                    Back
                  </Button>
                  <Button type="submit" disabled={busy || !canSubmit} loading={busy}>
                    {busy ? "Creating…" : "Create tenancy & get invite link"}
                  </Button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </form>
      </div>
    </InnerPageShell>
  );
}
