import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import app from "../src/index";
import { signup, login, get, post, patch, type TestUser } from "./helpers";
import { getDb } from "../src/lib/firebase";

/**
 * End-to-end API tests against the Firebase Emulator Suite.
 * Run `npm run emulators` first (or let CI do it via emulators:exec).
 *
 * Covers the "done means" guarantees:
 *  - outsiders are blocked (403) on every tenancy-scoped route
 *  - a locked move-in record cannot be changed by anyone
 *  - settlement balances are computed correctly, including
 *    deductions above the deposit
 */

let owner: TestUser;
let tenant: TestUser;
let outsider: TestUser;

beforeAll(async () => {
  owner = await signup("owner@test.dev", "password123", "Olivia Owner");
  tenant = await signup("tenant@test.dev", "password123", "Tara Tenant");
  outsider = await signup("outsider@test.dev", "password123", "Oscar Outsider");
});

/** Creates a tenancy as owner and joins the tenant via the invite. */
async function makeJoinedTenancy(depositRupees = 1000): Promise<{ tenancyId: string; inviteToken: string }> {
  const res = await post(owner, "/api/tenancies").send({
    propertyLabel: "Flat 402, Test Apartments",
    depositPaise: depositRupees * 100,
    moveInDate: "2026-01-01",
    expectedMoveOutDate: "2026-12-31",
    side: "owner",
  });
  expect(res.status).toBe(201);
  const { tenancy, invite } = res.body;

  const preview = await get(tenant, `/api/invitations/${invite.token}`);
  expect(preview.status).toBe(200);
  expect(preview.body.invite.role).toBe("tenant");

  const accept = await post(tenant, `/api/invitations/${invite.token}/accept`);
  expect(accept.status).toBe(200);

  const detail = await get(owner, `/api/tenancies/${tenancy.id}`);
  expect(detail.body.tenancy.status).toBe("move_in_open");
  return { tenancyId: tenancy.id, inviteToken: invite.token };
}

/** Adds one room + one item as the tenant and submits the checklist. */
async function submitChecklist(tenancyId: string): Promise<{ roomId: string; itemId: string }> {
  const room = await post(tenant, `/api/tenancies/${tenancyId}/rooms`).send({ name: "Bedroom" });
  expect(room.status).toBe(201);
  const item = await post(tenant, `/api/rooms/${room.body.room.id}/items`).send({
    name: "North wall",
    condition: "good",
    note: "Small scuff near socket",
  });
  expect(item.status).toBe(201);
  const sub = await post(tenant, `/api/tenancies/${tenancyId}/submit-checklist`);
  expect(sub.status).toBe(200);
  expect(sub.body.status).toBe("awaiting_owner_review");
  return { roomId: room.body.room.id, itemId: item.body.item.id };
}

describe("auth", () => {
  it("signup, login, me and logout work", async () => {
    const u = await signup(`u${Date.now()}@test.dev`);
    const me = await get(u, "/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(u.email);

    const again = await login(u.email);
    expect(again.uid).toBe(u.uid);

    const out = await post(u, "/api/auth/logout");
    expect(out.status).toBe(200);
    const meAfter = await get(u, "/api/auth/me");
    expect(meAfter.status).toBe(401);
  });

  it("rejects bad credentials and weak input", async () => {
    const agent = request.agent(app);
    const bad = await agent.post("/api/auth/login").send({ email: "owner@test.dev", password: "wrong-password" });
    expect(bad.status).toBe(401);
    const weak = await post(owner, "/api/auth/signup").send({
      email: "weak@test.dev",
      password: "short",
      displayName: "W",
    });
    expect(weak.status).toBe(400);
  });
});

describe("tenancies and invites", () => {
  it("creates a tenancy with an invite and validates input", async () => {
    const bad = await post(owner, "/api/tenancies").send({
      propertyLabel: "X",
      depositPaise: -5,
      moveInDate: "2026-01-01",
      side: "owner",
    });
    expect(bad.status).toBe(400);

    const badDates = await post(owner, "/api/tenancies").send({
      propertyLabel: "X",
      depositPaise: 100,
      moveInDate: "2026-06-01",
      expectedMoveOutDate: "2026-01-01",
      side: "tenant",
    });
    expect(badDates.status).toBe(400);

    const { tenancyId } = await makeJoinedTenancy();
    expect(tenancyId).toBeTruthy();
  });

  it("blocks outsiders and rejects used/expired invites", async () => {
    const { tenancyId, inviteToken } = await makeJoinedTenancy();

    // Outsider cannot see the tenancy at all.
    const out = await get(outsider, `/api/tenancies/${tenancyId}`);
    expect(out.status).toBe(403);
    expect(out.body.code).toBe("FORBIDDEN");

    const list = await get(outsider, "/api/tenancies");
    expect(list.body.tenancies.every((t: { id: string }) => t.id !== tenancyId)).toBe(true);

    // The used invite is dead.
    const reuse = await get(tenant, `/api/invitations/${inviteToken}`);
    expect([409, 410]).toContain(reuse.status);

    // An expired invite is dead too — age it manually via Admin SDK.
    const create = await post(owner, "/api/tenancies").send({
      propertyLabel: "Expired Invite Flat",
      depositPaise: 5000,
      moveInDate: "2026-01-01",
      side: "owner",
    });
    const token2 = create.body.invite.token;
    await getDb()
      .collection("invitations")
      .doc(token2)
      .update({ expiresAt: new Date(Date.now() - 1000).toISOString() });
    const expired = await get(tenant, `/api/invitations/${token2}`);
    expect(expired.status).toBe(410);
    expect(expired.body.code).toBe("INVITE_EXPIRED");
  });
});

describe("checklist, review and lock", () => {
  let tenancyId: string;
  let itemId: string;

  beforeAll(async () => {
    ({ tenancyId } = await makeJoinedTenancy());
    ({ itemId } = await submitChecklist(tenancyId));
  });

  it("enforces who can edit the checklist", async () => {
    // Owner cannot add rooms/items — only the tenant builds it.
    const ownerRoom = await post(owner, `/api/tenancies/${tenancyId}/rooms`).send({ name: "Kitchen" });
    expect(ownerRoom.status).toBe(403);

    // Outsider cannot even read the checklist.
    const out = await get(outsider, `/api/tenancies/${tenancyId}/checklist`);
    expect(out.status).toBe(403);

    // Tenant edits are allowed while awaiting review? No — status is
    // awaiting_owner_review, so item PATCH is locked for everyone.
    const patchWhileReview = await patch(tenant, `/api/items/${itemId}`).send({ note: "changed" });
    expect(patchWhileReview.status).toBe(409);
  });

  it("locks permanently once the owner accepts everything", async () => {
    const res = await post(owner, `/api/items/${itemId}/respond`).send({ action: "accept" });
    expect(res.status).toBe(200);
    expect(res.body.locked).toBe(true);

    const detail = await get(owner, `/api/tenancies/${tenancyId}`);
    expect(detail.body.tenancy.status).toBe("move_in_locked");
    expect(detail.body.tenancy.lockedAt).toBeTruthy();

    // Now NOTHING can change it — not tenant, not owner.
    expect((await patch(tenant, `/api/items/${itemId}`).send({ note: "hack" })).status).toBe(409);
    expect((await post(tenant, `/api/tenancies/${tenancyId}/rooms`).send({ name: "X" })).status).toBe(409);
    expect((await post(tenant, `/api/tenancies/${tenancyId}/submit-checklist`)).status).toBe(409);
    expect((await post(owner, `/api/items/${itemId}/respond`).send({ action: "dispute", note: "late" })).status).toBe(409);
    // Move-out photos are also locked out.
    expect((await post(tenant, `/api/items/${itemId}/photos?phase=move_in`)).status).toBe(409);
  });
});

describe("disputes and resubmission", () => {
  let tenancyId: string;
  let itemId: string;

  beforeAll(async () => {
    ({ tenancyId } = await makeJoinedTenancy());
    ({ itemId } = await submitChecklist(tenancyId));
  });

  it("owner dispute → tenant fixes → resubmit → owner accepts → lock", async () => {
    // Dispute requires a note.
    const noNote = await post(owner, `/api/items/${itemId}/respond`).send({ action: "dispute" });
    expect(noNote.status).toBe(400);

    const dispute = await post(owner, `/api/items/${itemId}/respond`).send({
      action: "dispute",
      note: "There was a bigger scuff at move-in",
      proposedCondition: "fair",
    });
    expect(dispute.status).toBe(200);
    expect(dispute.body.locked).toBe(false);
    expect(dispute.body.disputed).toBe(true);

    // While disputed, owner cannot respond again (not awaiting review).
    const early = await post(owner, `/api/items/${itemId}/respond`).send({ action: "accept" });
    expect(early.status).toBe(409);

    // Tenant CAN edit while disputed and resubmits.
    const fix = await patch(tenant, `/api/items/${itemId}`).send({ condition: "fair" });
    expect(fix.status).toBe(200);
    const resub = await post(tenant, `/api/tenancies/${tenancyId}/submit-checklist`);
    expect(resub.status).toBe(200);

    const accept = await post(owner, `/api/items/${itemId}/respond`).send({ action: "accept" });
    expect(accept.body.locked).toBe(true);
  });
});

describe("move-out, deductions and settlement math", () => {
  let tenancyId: string;
  let d1: string;

  beforeAll(async () => {
    ({ tenancyId } = await makeJoinedTenancy(1000)); // ₹1,000 deposit = 100,000 paise
    const { itemId } = await submitChecklist(tenancyId);
    await post(owner, `/api/items/${itemId}/respond`).send({ action: "accept" }); // locks

    // Move-out can only start from locked state.
    const early = await post(outsider, `/api/tenancies/${tenancyId}/start-move-out`).send({});
    expect(early.status).toBe(403);
    const start = await post(tenant, `/api/tenancies/${tenancyId}/start-move-out`).send({
      actualMoveOutDate: "2026-12-01",
    });
    expect(start.status).toBe(200);

    // Three deductions: one above the deposit, one to dispute, one pending.
    const mk = (description: string, amountPaise: number) =>
      post(owner, `/api/tenancies/${tenancyId}/deductions`).send({ description, amountPaise, reason: "Test reason" });
    expect((await mk("Excess wear", 110000)).status).toBe(201); // ₹1,100 > ₹1,000 deposit
    d1 = (await mk("Broken chair", 30000)).body.deduction.id;
    expect((await mk("Wall repaint", 50000)).status).toBe(201); // stays 'proposed'
    expect(d1).toBeTruthy();
  });

  it("enforces deduction permissions", async () => {
    const out = await post(outsider, `/api/tenancies/${tenancyId}/deductions`).send({
      description: "X", amountPaise: 100, reason: "Y",
    });
    expect(out.status).toBe(403);
    const tenantPropose = await post(tenant, `/api/tenancies/${tenancyId}/deductions`).send({
      description: "X", amountPaise: 100, reason: "Y",
    });
    expect(tenantPropose.status).toBe(403);
    // Owner cannot respond to deductions — that's the tenant's job.
    const ownerRespond = await post(owner, `/api/deductions/${d1}/respond`).send({ action: "accept" });
    expect(ownerRespond.status).toBe(403);
  });

  it("computes the settlement correctly, including over-deposit amounts", async () => {
    // Tenant accepts d1? No — d1 is Broken chair ₹300 (30,000 paise)… wait:
    // deductions: "Excess wear" 110,000 (auto id unknown — refetch), d1 30,000, d2 50,000.
    const res = await get(tenant, `/api/tenancies/${tenancyId}/settlement`);
    expect(res.status).toBe(200);
    const { summary, deductions } = res.body;
    expect(summary.depositPaise).toBe(100000);
    expect(summary.proposedDeductionsPaise).toBe(190000);
    expect(summary.hasUnresolvedDisputes).toBe(true);

    const excess = deductions.find((d: { description: string }) => d.description === "Excess wear");
    await post(tenant, `/api/deductions/${excess.id}/respond`).send({ action: "accept" });
    await post(tenant, `/api/deductions/${d1}/respond`).send({ action: "dispute", note: "Chair was already broken" });

    const res2 = await get(owner, `/api/tenancies/${tenancyId}/settlement`);
    const s2 = res2.body.summary;
    expect(s2.acceptedDeductionsPaise).toBe(110000);
    expect(s2.disputedDeductionsPaise).toBe(30000);
    expect(s2.proposedDeductionsPaise).toBe(50000);
    // balance = deposit - accepted = 100000 - 110000 = -10000
    expect(s2.balancePaise).toBe(-10000);
    // excess beyond deposit shown separately
    expect(s2.deductionsAboveDepositPaise).toBe(10000);
    expect(s2.hasUnresolvedDisputes).toBe(true);
  });

  it("serves a settlement PDF to members only", async () => {
    const pdf = await get(owner, `/api/tenancies/${tenancyId}/settlement.pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers["content-type"]).toContain("application/pdf");
    expect(pdf.body.slice(0, 5).toString()).toBe("%PDF-");

    const out = await get(outsider, `/api/tenancies/${tenancyId}/settlement.pdf`);
    expect(out.status).toBe(403);
  });
});
