import { Router } from "express";
import PDFDocument from "pdfkit";
import { z } from "zod";
import { getDb } from "../lib/firebase";
import { requireMembership } from "../lib/access";
import { parseBody, isoDateString, paiseField, assertNoSensitiveData } from "../lib/validate";
import { asyncHandler } from "../lib/asyncHandler";
import { audit } from "../lib/audit";
import { notifyUser } from "../lib/notify";
import { forbidden, conflict, notFound, ApiError } from "../lib/errors";
import { requireAuth } from "../middleware/auth";
import type {
  Deduction,
  Tenancy,
  SettlementSummary,
  Item,
  AIComparisonSuggestion,
  ManualComparisonRecord,
  ComparisonDecision,
  ItemComment,
} from "@rentproof/shared";

export const settlementRouter = Router();

const uid = (req: { user?: { uid: string } }) => req.user!.uid;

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

/** WinAnsi-safe currency string for PDFKit's built-in Helvetica font */
const pdfInr = (paise: number) =>
  `Rs. ${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// ── Start move-out (Tenant only) ─────────────────────────────────
const startMoveOutSchema = z.object({ actualMoveOutDate: isoDateString.optional() });

settlementRouter.post(
  "/tenancies/:id/start-move-out",
  requireAuth,
  asyncHandler(async (req, res) => {
    const m = await requireMembership(req.params.id, uid(req));
    if (m.role !== "tenant") {
      throw forbidden("Only the tenant starts move-out");
    }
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
    await audit(m.tenancy.id, uid(req), "tenancy.move_out_started", "tenancy", m.tenancy.id, {
      actualMoveOutDate: input.actualMoveOutDate,
    });
    await notifyUser({
      userId: m.tenancy.ownerId,
      tenancyId: m.tenancy.id,
      type: "info",
      title: `Move-out started for ${m.tenancy.propertyLabel}`,
      message: "The tenant has started uploading move-out evidence for comparison.",
      actionUrl: `/tenancies/${m.tenancy.id}/compare`,
    });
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
    assertNoSensitiveData(input.description);
    assertNoSensitiveData(input.reason);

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

    if (m.tenancy.status === "move_out_open") {
      await getDb().collection("tenancies").doc(m.tenancy.id).update({
        status: "deductions_open",
        updatedAt: now,
      });
    }
    await audit(m.tenancy.id, uid(req), "deduction.proposed", "deduction", ref.id, {
      description: input.description,
      amountPaise: input.amountPaise,
    });
    await notifyUser({
      userId: m.tenancy.tenantId,
      tenancyId: m.tenancy.id,
      type: "warning",
      title: `Deduction proposed: ${inr(input.amountPaise)}`,
      message: `${input.description} — review and accept or dispute this deduction.`,
      actionUrl: `/tenancies/${m.tenancy.id}/deductions`,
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
    if (deduction.status !== "proposed") {
      throw conflict("You have already responded to this deduction", "ALREADY_RESPONDED");
    }
    const input = parseBody(respondSchema, req.body);
    assertNoSensitiveData(input.note);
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
    await audit(
      deduction.tenancyId,
      uid(req),
      `deduction.${input.action === "accept" ? "accepted" : "disputed"}`,
      "deduction",
      deduction.id,
      { description: deduction.description, amountPaise: deduction.amountPaise, note: input.note },
    );
    await notifyUser({
      userId: m.tenancy.ownerId,
      tenancyId: deduction.tenancyId,
      type: input.action === "accept" ? "success" : "alert",
      title: `Deduction ${input.action === "accept" ? "accepted" : "disputed"}: ${deduction.description}`,
      message:
        input.action === "accept"
          ? `Tenant accepted ${inr(deduction.amountPaise)} for "${deduction.description}".`
          : `Tenant disputed ${inr(deduction.amountPaise)} for "${deduction.description}": ${input.note}`,
      actionUrl: `/tenancies/${deduction.tenancyId}/settlement`,
    });
    res.json({ ok: true });
  }),
);

interface PdfComparisonRow {
  item: Item & { id: string };
  latestAI: AIComparisonSuggestion | null;
  latestManual: ManualComparisonRecord | null;
  ownerDecision: ComparisonDecision | null;
  tenantDecision: ComparisonDecision | null;
  comments: ItemComment[];
}

// ── Settlement PDF (includes AI suggestions + human decisions!) ──
settlementRouter.get(
  "/tenancies/:id/settlement.pdf",
  requireAuth,
  asyncHandler(async (req, res) => {
    const m = await requireMembership(req.params.id, uid(req));
    const db = getDb();
    const tRef = db.collection("tenancies").doc(m.tenancy.id);

    const [dedSnap, ownerSnap, tenantSnap, itemsSnap, aiSnap, manualSnap, decisionsSnap, commentsSnap] =
      await Promise.all([
        db.collection("deductions").where("tenancyId", "==", m.tenancy.id).get(),
        m.tenancy.ownerId ? db.collection("profiles").doc(m.tenancy.ownerId).get() : Promise.resolve(null),
        m.tenancy.tenantId ? db.collection("profiles").doc(m.tenancy.tenantId).get() : Promise.resolve(null),
        db.collection("items").where("tenancyId", "==", m.tenancy.id).get(),
        tRef.collection("ai_comparisons").get(),
        tRef.collection("manual_comparisons").get(),
        tRef.collection("comparison_decisions").get(),
        tRef.collection("item_comments").get(),
      ]);

    const deductions = dedSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as Deduction & { id: string })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const summary = summarize(m.tenancy, deductions);
    const name = (s: FirebaseFirestore.DocumentSnapshot | null) =>
      s?.exists ? (s.data()!.displayName as string) || s.data()!.email : "Not joined";

    const items = itemsSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as Item & { id: string })
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

    const itemNames = new Map<string, string>();
    items.forEach((it) => itemNames.set(it.id, it.name));

    const latestAIByItem = new Map<string, AIComparisonSuggestion>();
    for (const d of aiSnap.docs) {
      const r = { id: d.id, ...d.data() } as AIComparisonSuggestion;
      const cur = latestAIByItem.get(r.itemId);
      if (!cur || r.createdAt > cur.createdAt) latestAIByItem.set(r.itemId, r);
    }

    const latestManualByItem = new Map<string, ManualComparisonRecord>();
    for (const d of manualSnap.docs) {
      const r = { id: d.id, ...d.data() } as ManualComparisonRecord;
      const cur = latestManualByItem.get(r.itemId);
      if (!cur || r.createdAt > cur.createdAt) latestManualByItem.set(r.itemId, r);
    }

    const ownerDecByItem = new Map<string, ComparisonDecision>();
    const tenantDecByItem = new Map<string, ComparisonDecision>();
    for (const d of decisionsSnap.docs) {
      const r = { id: d.id, ...d.data() } as ComparisonDecision;
      const target = r.userRole === "owner" ? ownerDecByItem : tenantDecByItem;
      const cur = target.get(r.itemId);
      if (!cur || r.seq > cur.seq) target.set(r.itemId, r);
    }

    const commentsByItem = new Map<string, ItemComment[]>();
    for (const d of commentsSnap.docs) {
      const c = { id: d.id, ...d.data() } as ItemComment;
      if (c.phase !== "comparison") continue;
      const list = commentsByItem.get(c.itemId) ?? [];
      list.push(c);
      commentsByItem.set(c.itemId, list);
    }

    const comparisonRows: PdfComparisonRow[] = items.map((item) => ({
      item,
      latestAI: latestAIByItem.get(item.id) ?? null,
      latestManual: latestManualByItem.get(item.id) ?? null,
      ownerDecision: ownerDecByItem.get(item.id) ?? null,
      tenantDecision: tenantDecByItem.get(item.id) ?? null,
      comments: (commentsByItem.get(item.id) ?? []).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    }));

    const pdf = await buildSettlementPdf({
      tenancy: m.tenancy,
      summary,
      deductions,
      comparisonRows,
      ownerName: name(ownerSnap),
      tenantName: name(tenantSnap),
      itemNames,
    });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="rentproof-settlement-${m.tenancy.id}.pdf"`,
    );
    res.send(pdf);
  }),
);

interface PdfData {
  tenancy: Tenancy & { id: string };
  summary: SettlementSummary;
  deductions: (Deduction & { id: string })[];
  comparisonRows: PdfComparisonRow[];
  ownerName: string;
  tenantName: string;
  itemNames: Map<string, string>;
}

function formatChangeLabel(changeType: string): string {
  if (changeType === "no_visible_change" || changeType === "no_change") return "No visible change";
  if (changeType === "possible_change") return "Possible change";
  return "Unclear";
}

function formatHumanDecision(dec: ComparisonDecision | null): string {
  if (!dec) return "Pending (no response recorded)";
  const verdict = dec.decision === "agree" ? "Agreed" : "Disagreed";
  return dec.note ? `${verdict} - "${dec.note}"` : verdict;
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
    doc.fontSize(20).fillColor("#102A43").text("RentProof - Deposit Settlement Report", { align: "left" });
    doc.moveDown(0.3);
    doc
      .fontSize(9)
      .fillColor("#555555")
      .text(
        `Generated ${new Date().toISOString().slice(0, 10)} | Evidence & dispute summary only. RentProof never transfers money and this is not legal advice.`,
      );
    doc.moveDown();

    // Parties & property
    doc.fontSize(11).fillColor("#102A43").text(`Property: ${t.propertyLabel}`);
    doc
      .fontSize(10)
      .fillColor("#333333")
      .text(`Owner: ${d.ownerName}`)
      .text(`Tenant: ${d.tenantName}`)
      .text(
        `Move-in: ${t.moveInDate}${t.expectedMoveOutDate ? ` | Expected end: ${t.expectedMoveOutDate}` : ""}${t.actualMoveOutDate ? ` | Actual move-out: ${t.actualMoveOutDate}` : ""}`,
      )
      .text(`Move-in lock status: ${t.lockedAt ? `Locked on ${t.lockedAt.slice(0, 10)}` : t.status}`)
      .moveDown();

    // Item Condition Comparisons (AI Suggestions + Human Decisions)
    doc.fontSize(12).fillColor("#102A43").text("Item Comparisons (AI Suggestions & Human Decisions)");
    doc.moveDown(0.3);
    if (d.comparisonRows.length === 0) {
      doc.fontSize(9).fillColor("#666666").text("No checklist items recorded.");
    } else {
      d.comparisonRows.forEach((row, idx) => {
        const roomPrefix = row.item.roomName ? `${row.item.roomName} - ` : "";
        doc
          .fontSize(10)
          .fillColor("#102A43")
          .text(
            `${idx + 1}. ${roomPrefix}${row.item.name} (Move-in condition: ${row.item.condition}${row.item.note ? ` - "${row.item.note}"` : ""})`,
          );

        if (row.latestAI) {
          doc
            .fontSize(9)
            .fillColor("#555555")
            .text(
              `   AI suggestion: ${formatChangeLabel(row.latestAI.changeType)} (${Math.round(row.latestAI.confidence * 100)}% confidence) - ${row.latestAI.description}${row.latestAI.location ? ` [Location: ${row.latestAI.location}]` : ""}`,
            );
        } else {
          doc.fontSize(9).fillColor("#777777").text("   AI suggestion: Not run");
        }

        if (row.latestManual) {
          doc
            .fontSize(9)
            .fillColor("#555555")
            .text(
              `   Manual comparison (${row.latestManual.authorRole}): ${formatChangeLabel(row.latestManual.changeType)} - "${row.latestManual.note}"`,
            );
        }

        doc
          .fontSize(9)
          .fillColor("#333333")
          .text(`   Owner decision: ${formatHumanDecision(row.ownerDecision)}`)
          .text(`   Tenant decision: ${formatHumanDecision(row.tenantDecision)}`);

        row.comments.forEach((c) => {
          doc
            .fontSize(8.5)
            .fillColor("#555555")
            .text(`   Comment (${c.authorName}, ${c.authorRole}): "${c.text}"`);
        });
        doc.moveDown(0.35);
      });
    }

    // Deductions table
    doc.moveDown(0.5);
    doc.fontSize(12).fillColor("#102A43").text("Proposed Deductions & Responses");
    doc.moveDown(0.35);
    if (d.deductions.length === 0) {
      doc.fontSize(10).fillColor("#666666").text("No deductions were proposed.");
    } else {
      const statusLabel: Record<string, string> = {
        proposed: "Awaiting tenant response (not accepted)",
        accepted: "Accepted by tenant",
        disputed: "DISPUTED by tenant",
      };
      d.deductions.forEach((ded, i) => {
        const itemName = ded.itemId ? d.itemNames.get(ded.itemId) ?? "General" : "General";
        doc
          .fontSize(10)
          .fillColor("#102A43")
          .text(`${i + 1}. ${ded.description}`)
          .fontSize(9)
          .fillColor("#555555")
          .text(`   Item: ${itemName} | Reason: ${ded.reason}`)
          .text(`   Amount: ${pdfInr(ded.amountPaise)} | Status: ${statusLabel[ded.status] ?? ded.status}`);
        if (ded.tenantNote) {
          doc.fillColor("#B3401E").text(`   Tenant dispute note: "${ded.tenantNote}"`).fillColor("#555555");
        }
        doc.moveDown(0.35);
      });
    }

    // Summary box
    doc.moveDown(0.6);
    doc.fontSize(12).fillColor("#102A43").text("Settlement Balance Summary");
    doc.moveDown(0.3);
    const rows: [string, string][] = [
      ["Deposit held", pdfInr(s.depositPaise)],
      ["Accepted deductions", `- ${pdfInr(s.acceptedDeductionsPaise)}`],
      ["Disputed deductions (shown separately)", pdfInr(s.disputedDeductionsPaise)],
      ["Awaiting tenant response (silence is never acceptance)", pdfInr(s.proposedDeductionsPaise)],
    ];
    rows.forEach(([label, val]) => {
      doc
        .fontSize(10)
        .fillColor("#333333")
        .text(label, { continued: true })
        .text(val, { align: "right" });
    });
    doc.moveDown(0.35);
    doc
      .fontSize(12)
      .fillColor(s.balancePaise >= 0 ? "#0F9D8A" : "#B3401E")
      .text(
        `Net Balance: ${s.balancePaise < 0 ? "- " : ""}${pdfInr(Math.abs(s.balancePaise))}`,
        { align: "left" },
      );

    if (s.deductionsAboveDepositPaise > 0) {
      doc
        .moveDown(0.25)
        .fontSize(9)
        .fillColor("#B3401E")
        .text(
          `Deductions above deposit: Accepted deductions exceed the deposit by ${pdfInr(s.deductionsAboveDepositPaise)}. This excess is reported separately.`,
        );
    }
    if (s.hasUnresolvedDisputes) {
      doc
        .moveDown(0.25)
        .fontSize(9)
        .fillColor("#B3401E")
        .text("Unresolved disputes remain open. Disputed and unanswered amounts are excluded from accepted deductions.");
    }

    doc.end();
  });
}
