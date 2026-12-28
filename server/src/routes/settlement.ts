import { Router } from "express";
import PDFDocument from "pdfkit";
import { z } from "zod";
import { getDb } from "../lib/firebase";
import { requireMembership } from "../lib/access";
import { parseBody, isoDateString, paiseField } from "../lib/validate";
import { asyncHandler } from "../lib/asyncHandler";
import { audit } from "../lib/audit";
import { forbidden, conflict, notFound, ApiError } from "../lib/errors";
import { requireAuth } from "../middleware/auth";
import type { Deduction, Tenancy, SettlementSummary, Item } from "@rentproof/shared";

export const settlementRouter = Router();

const uid = (req: { user?: { uid: string } }) => req.user!.uid;

// ── helpers ──────────────────────────────────────────────────────
async function loadTenancy(id: string) {
  const snap = await getDb().collection("tenancies").doc(id).get();
  if (!snap.exists) throw notFound("Tenancy not found");
  return { id: snap.id, ...snap.data() } as Tenancy & { id: string };
}

async function loadDeduction(id: string) {
  const snap = await getDb().collection("deductions").doc(id).get();
  if (!snap.exists) throw notFound("Deduction not found");
  return { id: snap.id, ...snap.data() } as Deduction & { id: string };
}

function summarize(tenancy: Tenancy, deductions: (Deduction & { id: string })[]): SettlementSummary {
  const sum = (status: string) =>
    deductions.filter((d) => d.status === status).reduce((a, d) => a + d.amountPaise, 0);
  const accepted = sum("accepted");
  const disputed = sum("disputed");
  const unresolvedCount = deductions.filter((d) => d.status === "proposed" || d.status === "disputed").length;
  return {
    depositPaise: tenancy.depositPaise,
    acceptedDeductionsPaise: accepted,
    disputedDeductionsPaise: disputed,
    proposedDeductionsPaise: sum("proposed"),
    balancePaise: tenancy.depositPaise - accepted,
    deductionsAboveDepositPaise: Math.max(0, accepted - tenancy.depositPaise),
    currency: "INR",
    hasUnresolvedDisputes: unresolvedCount > 0,
  };
}

const inr = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// ── Start move-out ───────────────────────────────────────────────
const startMoveOutSchema = z.object({ actualMoveOutDate: isoDateString.optional() });

settlementRouter.post(
  "/tenancies/:id/start-move-out",
  requireAuth,
  asyncHandler(async (req, res) => {
    const m = await requireMembership(req.params.id, uid(req));
    if (m.tenancy.status !== "move_in_locked") {
      throw conflict("Move-out can only start after the move-in record is locked", "INVALID_STATE");
    }
    const input = parseBody(startMoveOutSchema, req.body ?? {});
    if (input.actualMoveOutDate && input.actualMoveOutDate < m.tenancy.moveInDate) {
      throw new ApiError(400, "BAD_DATE", "Move-out date cannot be before move-in");
    }
    const now = new Date().toISOString();
    const update: Record<string, unknown> = { status: "move_out_open", updatedAt: now };
    if (input.actualMoveOutDate) update.actualMoveOutDate = input.actualMoveOutDate;
    await getDb().collection("tenancies").doc(m.tenancy.id).update(update);
    await audit(m.tenancy.id, uid(req), "tenancy.move_out_started", "tenancy", m.tenancy.id, {});
    res.json({ ok: true, status: "move_out_open" });
  }),
);

// ── Settlement view: summary + deductions (any member) ───────────
settlementRouter.get(
  "/tenancies/:id/settlement",
  requireAuth,
  asyncHandler(async (req, res) => {
    const m = await requireMembership(req.params.id, uid(req));
    const snap = await getDb().collection("deductions").where("tenancyId", "==", m.tenancy.id).get();
    const deductions = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as Deduction & { id: string })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    res.json({ summary: summarize(m.tenancy, deductions), deductions, role: m.role });
  }),
);

// ── Propose a deduction (owner only) ─────────────────────────────
const deductionSchema = z.object({
  itemId: z.string().optional(),
  description: z.string().trim().min(1).max(200),
  amountPaise: paiseField.min(1, "Deduction must be more than zero"),
  reason: z.string().trim().min(1).max(500),
});

settlementRouter.post(
  "/tenancies/:id/deductions",
  requireAuth,
  asyncHandler(async (req, res) => {
    const m = await requireMembership(req.params.id, uid(req));
    if (m.role !== "owner") throw forbidden("Only the owner proposes deductions");
    if (!["move_out_open", "deductions_open"].includes(m.tenancy.status)) {
      throw conflict("Deductions can only be proposed during move-out", "INVALID_STATE");
    }
    const input = parseBody(deductionSchema, req.body);

    // If the deduction links to an item, it must belong to this tenancy.
    if (input.itemId) {
      const itemSnap = await getDb().collection("items").doc(input.itemId).get();
      if (!itemSnap.exists || itemSnap.data()!.tenancyId !== m.tenancy.id) {
        throw notFound("Item not found in this tenancy");
      }
    }

    const now = new Date().toISOString();
    const ref = getDb().collection("deductions").doc();
    const deduction: Omit<Deduction, "id"> = {
      tenancyId: m.tenancy.id,
      itemId: input.itemId,
      description: input.description,
      amountPaise: input.amountPaise,
      reason: input.reason,
      proposedBy: uid(req),
      status: "proposed",
      createdAt: now,
      updatedAt: now,
    };
    await ref.set(deduction);

    // First deduction opens the deductions phase.
    if (m.tenancy.status === "move_out_open") {
      await getDb().collection("tenancies").doc(m.tenancy.id).update({
        status: "deductions_open",
        updatedAt: now,
      });
    }
    await audit(m.tenancy.id, uid(req), "deduction.proposed", "deduction", ref.id, {
      amountPaise: input.amountPaise,
    });
    res.status(201).json({ deduction: { id: ref.id, ...deduction } });
  }),
);

// ── Tenant responds to a deduction ───────────────────────────────
const respondSchema = z
  .object({
    action: z.enum(["accept", "dispute"]),
    note: z.string().trim().max(500).optional(),
  })
  .refine((d) => d.action === "accept" || (d.note && d.note.length > 0), {
    message: "A dispute needs a note explaining why",
    path: ["note"],
  });

settlementRouter.post(
  "/deductions/:id/respond",
  requireAuth,
  asyncHandler(async (req, res) => {
    const deduction = await loadDeduction(req.params.id);
    const m = await requireMembership(deduction.tenancyId, uid(req));
    if (m.role !== "tenant") throw forbidden("Only the tenant responds to deductions");
    if (m.tenancy.status !== "deductions_open") {
      throw conflict("Deductions are not open for response right now", "INVALID_STATE");
    }
    const input = parseBody(respondSchema, req.body);
    const now = new Date().toISOString();
    await getDb()
      .collection("deductions")
      .doc(deduction.id)
      .update({
        status: input.action === "accept" ? "accepted" : "disputed",
        tenantNote: input.action === "dispute" ? input.note : undefined,
        resolvedAt: now,
        updatedAt: now,
      });
    await audit(deduction.tenancyId, uid(req), `deduction.${input.action === "accept" ? "accepted" : "disputed"}`, "deduction", deduction.id, {});
    res.json({ ok: true });
  }),
);

// ── Settlement PDF ───────────────────────────────────────────────
settlementRouter.get(
  "/tenancies/:id/settlement.pdf",
  requireAuth,
  asyncHandler(async (req, res) => {
    const m = await requireMembership(req.params.id, uid(req));
    const db = getDb();
    const [dedSnap, ownerSnap, tenantSnap] = await Promise.all([
      db.collection("deductions").where("tenancyId", "==", m.tenancy.id).get(),
      db.collection("profiles").doc(m.tenancy.ownerId).get(),
      m.tenancy.tenantId ? db.collection("profiles").doc(m.tenancy.tenantId).get() : Promise.resolve(null),
    ]);
    const deductions = dedSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as Deduction & { id: string })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const summary = summarize(m.tenancy, deductions);
    const name = (s: FirebaseFirestore.DocumentSnapshot | null) =>
      s?.exists ? (s.data()!.displayName as string) || s.data()!.email : "—";

    const pdf = await buildSettlementPdf({
      tenancy: m.tenancy,
      summary,
      deductions,
      ownerName: name(ownerSnap),
      tenantName: name(tenantSnap),
      itemNames: await itemNameMap(m.tenancy.id),
    });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="rentproof-settlement-${m.tenancy.id}.pdf"`,
    );
    res.send(pdf);
  }),
);

async function itemNameMap(tenancyId: string): Promise<Map<string, string>> {
  const snap = await getDb().collection("items").where("tenancyId", "==", tenancyId).get();
  const map = new Map<string, string>();
  snap.docs.forEach((d) => map.set(d.id, (d.data() as Item).name));
  return map;
}

interface PdfData {
  tenancy: Tenancy & { id: string };
  summary: SettlementSummary;
  deductions: (Deduction & { id: string })[];
  ownerName: string;
  tenantName: string;
  itemNames: Map<string, string>;
}

function buildSettlementPdf(d: PdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const { tenancy: t, summary: s } = d;

    // Header
    doc.fontSize(20).fillColor("#102A43").text("RentProof — Deposit Settlement", { align: "left" });
    doc.moveDown(0.3);
    doc.fontSize(9).fillColor("#666").text(
      `Generated ${new Date().toISOString().slice(0, 10)} · This document records agreed and disputed amounts only. RentProof never transfers money and this is not legal advice.`,
    );
    doc.moveDown();

    // Parties & property
    doc.fontSize(11).fillColor("#102A43").text(`Property: ${t.propertyLabel}`, { continued: false });
    doc.fontSize(10).fillColor("#333")
      .text(`Owner: ${d.ownerName}`)
      .text(`Tenant: ${d.tenantName || "—"}`)
      .text(`Move-in: ${t.moveInDate}${t.actualMoveOutDate ? ` · Move-out: ${t.actualMoveOutDate}` : ""}`)
      .moveDown();

    // Deductions table
    doc.fontSize(12).fillColor("#102A43").text("Deductions");
    doc.moveDown(0.4);
    if (d.deductions.length === 0) {
      doc.fontSize(10).fillColor("#666").text("No deductions were proposed.");
    } else {
      const statusLabel: Record<string, string> = {
        proposed: "Awaiting tenant",
        accepted: "Accepted",
        disputed: "DISPUTED",
      };
      d.deductions.forEach((ded, i) => {
        const itemName = ded.itemId ? d.itemNames.get(ded.itemId) ?? "—" : "General";
        doc.fontSize(10).fillColor("#102A43")
          .text(`${i + 1}. ${ded.description}`, { continued: false })
          .fontSize(9).fillColor("#555")
          .text(`   Item: ${itemName} · Reason: ${ded.reason}`)
          .text(`   Amount: ${inr(ded.amountPaise)} · Status: ${statusLabel[ded.status] ?? ded.status}`);
        if (ded.tenantNote) {
          doc.fillColor("#B3401E").text(`   Tenant dispute: ${ded.tenantNote}`).fillColor("#555");
        }
        doc.moveDown(0.4);
      });
    }

    // Summary box
    doc.moveDown();
    doc.fontSize(12).fillColor("#102A43").text("Settlement summary");
    doc.moveDown(0.3);
    const rows: [string, number][] = [
      ["Deposit held", s.depositPaise],
      ["Accepted deductions", -s.acceptedDeductionsPaise],
      ["Disputed deductions (unresolved)", s.disputedDeductionsPaise],
      ["Awaiting tenant response", s.proposedDeductionsPaise],
    ];
    rows.forEach(([label, val]) => {
      doc.fontSize(10).fillColor("#333")
        .text(label, { continued: true })
        .text(`${val < 0 ? "−" : ""}${inr(Math.abs(val))}`, { align: "right" });
    });
    doc.moveDown(0.3);
    doc.fontSize(12).fillColor(s.balancePaise >= 0 ? "#0F9D8A" : "#B3401E")
      .text(`Balance: ${inr(s.balancePaise)}`, { align: "left" });
    if (s.deductionsAboveDepositPaise > 0) {
      doc.fontSize(9).fillColor("#B3401E")
        .text(
          `Note: accepted deductions exceed the deposit by ${inr(s.deductionsAboveDepositPaise)}. ` +
            `This amount is shown separately and was not deducted from the deposit.`,
        );
    }
    if (s.hasUnresolvedDisputes) {
      doc.moveDown(0.3).fontSize(9).fillColor("#B3401E")
        .text("Unresolved disputes remain open. This summary may change if disputes are resolved.");
    }

    doc.end();
  });
}
