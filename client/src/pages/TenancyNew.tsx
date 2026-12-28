import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import BackButton from "../components/BackButton";
import { api, ApiClientError } from "../lib/api";
import { rupeesToPaise } from "../lib/format";
import type { CreateTenancyResponse } from "../lib/types";
import { AlertTriangle } from "lucide-react";

const input =
  "w-full rounded-xl border border-navy/15 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal bg-white";
const label = "block text-sm font-semibold text-navy mb-1";

export default function TenancyNew() {
  const navigate = useNavigate();
  const [propertyLabel, setPropertyLabel] = useState("");
  const [address, setAddress] = useState("");
  const [deposit, setDeposit] = useState("");
  const [moveInDate, setMoveInDate] = useState("");
  const [moveOutDate, setMoveOutDate] = useState("");
  const [side, setSide] = useState<"owner" | "tenant">("owner");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const depositPaise = rupeesToPaise(deposit);
    if (!Number.isFinite(depositPaise) || depositPaise < 0) {
      setError("Enter a valid deposit amount");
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
      navigate(`/tenancies/${data.tenancy.id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not create tenancy");
      setBusy(false);
    }
  };

  return (
    <div className="max-w-xl">
      <BackButton />
      <h1 className="font-display font-bold text-2xl text-navy">New tenancy</h1>
      <p className="text-navy-soft text-sm mt-1 mb-6">
        Record the agreed deposit and dates. You'll get a private invite link for the other person.
      </p>

      <form onSubmit={onSubmit} className="bg-white rounded-2xl border border-navy/10 p-6 space-y-5">
        {error && <p className="text-sm text-coral bg-coral-soft rounded-lg px-3 py-2">{error}</p>}

        <div>
          <label className={label} htmlFor="property">Property</label>
          <input id="property" required placeholder="e.g. Flat 402, Sunrise Apartments" value={propertyLabel} onChange={(e) => setPropertyLabel(e.target.value)} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="address">Address <span className="text-navy-soft/60 font-normal">(optional)</span></label>
          <input id="address" placeholder="Street, city" value={address} onChange={(e) => setAddress(e.target.value)} className={input} />
          <p className="text-xs text-navy-soft/70 mt-1">Never enter ID numbers, Aadhaar, or bank details.</p>
        </div>

        <div>
          <label className={label} htmlFor="deposit">Deposit amount (₹)</label>
          <input id="deposit" type="number" min="0" step="0.01" required placeholder="e.g. 50000" value={deposit} onChange={(e) => setDeposit(e.target.value)} className={input} />
          <p className="text-xs text-navy-soft/70 mt-1">Stored securely as whole paise — we never move money.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={label} htmlFor="moveIn">Move-in date</label>
            <input id="moveIn" type="date" required value={moveInDate} onChange={(e) => setMoveInDate(e.target.value)} className={input} />
          </div>
          <div>
            <label className={label} htmlFor="moveOut">Expected move-out <span className="text-navy-soft/60 font-normal">(optional)</span></label>
            <input id="moveOut" type="date" min={moveInDate || undefined} value={moveOutDate} onChange={(e) => setMoveOutDate(e.target.value)} className={input} />
          </div>
        </div>

        <fieldset>
          <legend className={label}>I am the…</legend>
          <div className="grid grid-cols-2 gap-3">
            {(["owner", "tenant"] as const).map((s) => (
              <label
                key={s}
                className={`cursor-pointer rounded-xl border-2 px-4 py-3 text-center text-sm font-semibold capitalize transition-colors ${
                  side === s ? "border-teal bg-teal-soft text-teal" : "border-navy/15 text-navy-soft hover:border-navy/30"
                }`}
              >
                <input type="radio" name="side" value={s} checked={side === s} onChange={() => setSide(s)} className="sr-only" />
                {s}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex items-start gap-2 text-xs text-navy-soft bg-bg rounded-xl px-3 py-2.5">
          <AlertTriangle size={14} className="shrink-0 mt-0.5 text-gold" />
          RentProof records evidence and tracks disputes. It is not legal advice and never transfers money.
        </div>

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-xl bg-teal text-white font-semibold py-2.5 text-sm hover:bg-teal/90 disabled:opacity-60 transition-colors"
        >
          {busy ? "Creating…" : "Create tenancy & get invite link"}
        </button>
      </form>
    </div>
  );
}
