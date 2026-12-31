import { describe, it, expect, beforeAll, afterEach } from "vitest";
import zlib from "zlib";
import request from "supertest";
import app from "../src/index";
import { env } from "../src/config/env";
import { signup, login, get, post, patch, del, type TestUser } from "./helpers";
import { getDb } from "../src/lib/firebase";
import { hashInviteToken } from "../src/lib/invites";

/**
 * Extract readable text strings from a PDFKit buffer by inflating
 * FlateDecode streams so tests can verify actual PDF report contents.
 */
function extractPdfText(pdfBuffer: Buffer): string {
  const raw = pdfBuffer.toString("latin1");
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  const lines: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(raw)) !== null) {
    const bytes = Buffer.from(match[1], "latin1");
    let content = "";
    try {
      content = zlib.inflateSync(bytes).toString("latin1");
    } catch {
      content = match[1];
    }
    // PDFKit emits text lines as [<hex> kern <hex> ...] TJ
    const tjRegex = /\[([^\]]+)\]\s*TJ/g;
    let tj: RegExpExecArray | null;
    while ((tj = tjRegex.exec(content)) !== null) {
      const hexParts = Array.from(tj[1].matchAll(/<([0-9a-fA-F]+)>/g)).map((m) =>
        Buffer.from(m[1], "hex").toString("latin1"),
      );
      if (hexParts.length > 0) lines.push(hexParts.join(""));
    }
  }
  return lines.join("\n");
}

let owner: TestUser;
let tenant: TestUser;
let outsider: TestUser;

beforeAll(async () => {
  const ts = Date.now();
  owner = await signup(`owner-${ts}@test.dev`, "password123", "Olivia Owner");
  tenant = await signup(`tenant-${ts}@test.dev`, "password123", "Tara Tenant");
  outsider = await signup(`outsider-${ts}@test.dev`, "password123", "Oscar Outsider");
});

/** Creates a tenancy as owner and joins the tenant via the single-use invite. */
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
  expect(preview.body.preview.roleOffered).toBe("tenant");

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

describe("auth & security guards", () => {
  it("serves 200 OK on /, /health, and /api/health for Render and Vercel health checks", async () => {
    for (const path of ["/", "/health", "/api/health"]) {
      const res = await request(app).get(path);
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.service).toBe("rentproof-api");
    }
  });

  it("signup, login, password-reset, me and logout work", async () => {
    const u = await signup(`u${Date.now()}@test.dev`);
    const me = await get(u, "/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(u.email);

    const reset = await request(app).post("/api/auth/password-reset").send({ email: u.email });
    expect(reset.status).toBe(200);

    const again = await login(u.email);
    expect(again.uid).toBe(u.uid);

    const out = await post(u, "/api/auth/logout");
    expect(out.status).toBe(200);
    const meAfter = await get(u, "/api/auth/me");
    expect(meAfter.status).toBe(401);
  });

  it("rejects bad credentials, missing CSRF token, and Aadhaar/bank details", async () => {
    const agent = request.agent(app);
    const bad = await agent.post("/api/auth/login").send({ email: owner.email, password: "wrong-password" });
    expect(bad.status).toBe(401);

    // Missing X-CSRF-Token on an authenticated mutation must fail with 403 CSRF_FAILED
    const noCsrf = await owner.agent.post("/api/tenancies").send({
      propertyLabel: "CSRF Test",
      depositPaise: 1000,
      moveInDate: "2026-01-01",
      side: "owner",
    });
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.code).toBe("CSRF_FAILED");

    // Reject Aadhaar numbers and IFSC codes
    const aadhaarAttempt = await post(owner, "/api/tenancies").send({
      propertyLabel: "Flat 101",
      address: "Tenant Aadhaar 2345 6789 0123",
      depositPaise: 10000,
      moveInDate: "2026-01-01",
      side: "owner",
    });
    expect(aadhaarAttempt.status).toBe(400);
    expect(aadhaarAttempt.body.code).toBe("SENSITIVE_DATA_NOT_ALLOWED");

    const ifscAttempt = await post(owner, "/api/tenancies").send({
      propertyLabel: "Flat 101",
      address: "HDFC0001234",
      depositPaise: 10000,
      moveInDate: "2026-01-01",
      side: "owner",
    });
    expect(ifscAttempt.status).toBe(400);
    expect(ifscAttempt.body.code).toBe("SENSITIVE_DATA_NOT_ALLOWED");
  });
});

describe("tenancies and single-use expiring invites", () => {
  it("creates a tenancy with an invite and validates bad dates and negative/float amounts", async () => {
    const neg = await post(owner, "/api/tenancies").send({
      propertyLabel: "X",
      depositPaise: -5,
      moveInDate: "2026-01-01",
      side: "owner",
    });
    expect(neg.status).toBe(400);

    const floatPaise = await post(owner, "/api/tenancies").send({
      propertyLabel: "X",
      depositPaise: 100.5,
      moveInDate: "2026-01-01",
      side: "owner",
    });
    expect(floatPaise.status).toBe(400);

    const fakeCalendarDate = await post(owner, "/api/tenancies").send({
      propertyLabel: "X",
      depositPaise: 100,
      moveInDate: "2026-02-30",
      side: "owner",
    });
    expect(fakeCalendarDate.status).toBe(400);

    const badOrderDates = await post(owner, "/api/tenancies").send({
      propertyLabel: "X",
      depositPaise: 100,
      moveInDate: "2026-06-01",
      expectedMoveOutDate: "2026-01-01",
      side: "tenant",
    });
    expect(badOrderDates.status).toBe(400);

    const { tenancyId } = await makeJoinedTenancy();
    expect(tenancyId).toBeTruthy();
  });

  it("stores invite tokens ONLY as SHA-256 hashes, formats <FRONTEND_URL>/invite#<token>, and tracks all 5 statuses", async () => {
    // Tenant can also create a tenancy and invite the owner
    const created = await post(tenant, "/api/tenancies").send({
      propertyLabel: "Tenant-Created Flat 12B",
      depositPaise: 200000,
      moveInDate: "2026-03-01",
      side: "tenant",
    });
    expect(created.status).toBe(201);
    const tenancyId = created.body.tenancy.id as string;
    const rawToken = created.body.invite.token as string;
    const inviteUrl = created.body.inviteUrl as string;

    // Exact <FRONTEND_URL>/invite#<token> format, >= 32 bytes random base64url
    expect(rawToken.length).toBeGreaterThanOrEqual(40);
    expect(inviteUrl).toBe(`https://rentproof.vercel.app/invite#${rawToken}`);

    // Firestore MUST NOT store the raw token as doc ID or field — ONLY SHA-256 hash
    const rawSnap = await getDb().collection("invitations").doc(rawToken).get();
    expect(rawSnap.exists).toBe(false);
    const hashedId = hashInviteToken(rawToken);
    const hashedSnap = await getDb().collection("invitations").doc(hashedId).get();
    expect(hashedSnap.exists).toBe(true);
    expect(hashedSnap.data()?.token).toBeUndefined();
    expect(hashedSnap.data()?.tokenHash).toBe(hashedId);

    // Status 1: not_sent
    const st1 = await get(tenant, `/api/tenancies/${tenancyId}/invite`);
    expect(st1.body.status).toBe("not_sent");

    // Status 2: pending (after [Send invite] / [Copy link] / [Share on WhatsApp])
    const markSent = await post(tenant, `/api/tenancies/${tenancyId}/invite/send`);
    expect(markSent.status).toBe(200);
    expect(markSent.body.status).toBe("pending");

    // Unauthenticated visitor opening link gets ONLY limited preview (who invited, property, role offered)
    const anonPreview = await request(app).get(`/api/invitations/${rawToken}`);
    expect(anonPreview.status).toBe(200);
    expect(anonPreview.body.authenticated).toBe(false);
    expect(anonPreview.body.preview).toEqual({
      invitedByName: "Tara Tenant",
      propertyLabel: "Tenant-Created Flat 12B",
      roleOffered: "owner",
    });
    expect(anonPreview.body.tenancy).toBeUndefined(); // no depositPaise leaked

    // Self-invite blocked with 409 SELF_INVITE
    const selfPreview = await get(tenant, `/api/invitations/${rawToken}`);
    expect(selfPreview.status).toBe(409);
    expect(selfPreview.body.code).toBe("SELF_INVITE");
    const selfAccept = await post(tenant, `/api/invitations/${rawToken}/accept`);
    expect(selfAccept.status).toBe(409);
    expect(selfAccept.body.code).toBe("SELF_INVITE");

    // Status 3: cancelled (via [Cancel invite])
    const cancelled = await post(tenant, `/api/tenancies/${tenancyId}/invite/cancel`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe("cancelled");
    const cancelledPreview = await get(owner, `/api/invitations/${rawToken}`);
    expect(cancelledPreview.status).toBe(410);
    expect(cancelledPreview.body.code).toBe("INVITE_CANCELLED");

    // [Create new link] mints fresh token; recipient [Decline] marks it cancelled
    const recreated = await post(tenant, `/api/tenancies/${tenancyId}/invite`).send({});
    expect(recreated.status).toBe(201);
    const declineRes = await post(owner, `/api/invitations/${recreated.body.invite.token}/decline`);
    expect(declineRes.status).toBe(200);
    expect((await get(tenant, `/api/tenancies/${tenancyId}/invite`)).body.status).toBe("cancelled");

    // Status 4: expired
    const forExpiry = await post(tenant, `/api/tenancies/${tenancyId}/invite`).send({});
    const expToken = forExpiry.body.invite.token as string;
    await getDb()
      .collection("invitations")
      .doc(hashInviteToken(expToken))
      .update({ expiresAt: new Date(Date.now() - 1000).toISOString() });
    const expPreview = await request(app).get(`/api/invitations/${expToken}`);
    expect(expPreview.status).toBe(410);
    expect(expPreview.body.code).toBe("INVITE_EXPIRED");
    expect((await get(tenant, `/api/tenancies/${tenancyId}/invite`)).body.status).toBe("expired");

    // Status 5: joined — single transaction prevents two simultaneous users from both joining!
    const finalMint = await post(tenant, `/api/tenancies/${tenancyId}/invite`).send({ markSent: true });
    const raceToken = finalMint.body.invite.token as string;
    const [r1, r2] = await Promise.all([
      post(owner, `/api/invitations/${raceToken}/accept`),
      post(outsider, `/api/invitations/${raceToken}/accept`),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses[0]).toBe(200);
    expect([409, 410]).toContain(statuses[1]);
    expect((await get(tenant, `/api/tenancies/${tenancyId}/invite`)).body.status).toBe("joined");
  });

  it("blocks outsiders, third persons on filled roles, and rejects used/replaced/expired invites", async () => {
    const { tenancyId, inviteToken } = await makeJoinedTenancy();

    // Health endpoint works through /api/health for Vercel rewrite wake checks
    const health = await request(app).get("/api/health");
    expect(health.status).toBe(200);
    expect(health.body.ok).toBe(true);

    const out = await get(outsider, `/api/tenancies/${tenancyId}`);
    expect(out.status).toBe(403);
    expect(out.body.code).toBe("FORBIDDEN");

    const list = await get(outsider, "/api/tenancies");
    expect(list.body.tenancies.every((t: { id: string }) => t.id !== tenancyId)).toBe(true);

    // Reused invite is rejected with 410 INVITE_USED
    const reuse = await get(outsider, `/api/invitations/${inviteToken}`);
    expect(reuse.status).toBe(410);
    expect(reuse.body.code).toBe("INVITE_USED");

    // Creating a new link cancels the older link
    const create = await post(owner, "/api/tenancies").send({
      propertyLabel: "Regen Invite Flat",
      depositPaise: 5000,
      moveInDate: "2026-01-01",
      side: "owner",
    });
    const oldToken = create.body.invite.token as string;
    const regen = await post(owner, `/api/tenancies/${create.body.tenancy.id}/invite`).send({});
    expect(regen.status).toBe(201);
    const newToken = regen.body.invite.token as string;
    expect(newToken).not.toBe(oldToken);

    const oldCheck = await get(tenant, `/api/invitations/${oldToken}`);
    expect(oldCheck.status).toBe(410);
    expect(oldCheck.body.code).toBe("INVITE_CANCELLED");

    // Expire the new invite via its SHA-256 hash doc ID and verify 410 INVITE_EXPIRED
    await getDb()
      .collection("invitations")
      .doc(hashInviteToken(newToken))
      .update({ expiresAt: new Date(Date.now() - 1000).toISOString() });
    const expired = await get(tenant, `/api/invitations/${newToken}`);
    expect(expired.status).toBe(410);
    expect(expired.body.code).toBe("INVITE_EXPIRED");
  });
});

describe("checklist, comments, uploads validation, review and lock", () => {
  let tenancyId: string;
  let itemId: string;

  beforeAll(async () => {
    ({ tenancyId } = await makeJoinedTenancy());
    ({ itemId } = await submitChecklist(tenancyId));
  });

  it("enforces who can edit the checklist and allows move-in comments pre-lock", async () => {
    // Owner cannot add rooms/items
    const ownerRoom = await post(owner, `/api/tenancies/${tenancyId}/rooms`).send({ name: "Kitchen" });
    expect(ownerRoom.status).toBe(403);

    // Outsider cannot read or comment
    expect((await get(outsider, `/api/tenancies/${tenancyId}/checklist`)).status).toBe(403);
    expect(
      (await post(outsider, `/api/items/${itemId}/comments`).send({ text: "Intruder", phase: "move_in" })).status,
    ).toBe(403);

    // Double submit is harmless and idempotent
    const dupSubmit = await post(tenant, `/api/tenancies/${tenancyId}/submit-checklist`);
    expect(dupSubmit.status).toBe(200);
    expect(dupSubmit.body.unchanged).toBe(true);

    // Owner adds a move-in comment without accepting/disputing yet (silence is not acceptance)
    const comment = await post(owner, `/api/items/${itemId}/comments`).send({
      text: "Can you confirm if the scuff is near the top or bottom?",
      phase: "move_in",
    });
    expect(comment.status).toBe(201);

    const chk = await get(tenant, `/api/tenancies/${tenancyId}/checklist`);
    expect(chk.body.tenancy.status).toBe("awaiting_owner_review");
    expect(chk.body.rooms[0].items[0].comments).toHaveLength(1);

    // Item PATCH is blocked while awaiting review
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

    // Locked record cannot be edited, deleted, commented on (move_in), or uploaded to
    expect((await patch(tenant, `/api/items/${itemId}`).send({ note: "hack" })).status).toBe(409);
    expect((await del(tenant, `/api/items/${itemId}`)).status).toBe(409);
    expect((await post(tenant, `/api/tenancies/${tenancyId}/rooms`).send({ name: "X" })).status).toBe(409);
    expect((await post(tenant, `/api/tenancies/${tenancyId}/submit-checklist`)).status).toBe(409);
    expect((await post(owner, `/api/items/${itemId}/respond`).send({ action: "dispute", note: "late" })).status).toBe(
      409,
    );
    expect(
      (await post(owner, `/api/items/${itemId}/comments`).send({ text: "late comment", phase: "move_in" })).status,
    ).toBe(409);
    expect((await post(tenant, `/api/items/${itemId}/photos?phase=move_in`)).status).toBe(409);
  });
});

describe("disputes, edited-item re-review, and file magic-byte checks", () => {
  it("requires owner re-review if tenant modifies a previously accepted item during dispute", async () => {
    const { tenancyId } = await makeJoinedTenancy();
    const room = await post(tenant, `/api/tenancies/${tenancyId}/rooms`).send({ name: "Living Room" });
    const itemA = (
      await post(tenant, `/api/rooms/${room.body.room.id}/items`).send({ name: "Sofa", condition: "excellent" })
    ).body.item.id;
    const itemB = (
      await post(tenant, `/api/rooms/${room.body.room.id}/items`).send({ name: "Table", condition: "good" })
    ).body.item.id;

    // Reject spoofed file magic bytes (text bytes pretending to be image/jpeg) while keeping item text intact
    const spoofUpload = await tenant.agent
      .post(`/api/items/${itemA}/photos?phase=move_in`)
      .set("x-csrf-token", tenant.csrf)
      .attach("file", Buffer.from("not-a-real-jpeg-file-content"), {
        filename: "spoof.jpg",
        contentType: "image/jpeg",
      });
    expect(spoofUpload.status).toBe(400);
    expect(spoofUpload.body.code).toBe("BAD_FILE_SIGNATURE");

    await post(tenant, `/api/tenancies/${tenancyId}/submit-checklist`);

    // Owner accepts Item A, disputes Item B
    expect((await post(owner, `/api/items/${itemA}/respond`).send({ action: "accept" })).body.locked).toBe(false);
    const disp = await post(owner, `/api/items/${itemB}/respond`).send({
      action: "dispute",
      note: "Scratch on table corner",
      proposedCondition: "fair",
    });
    expect(disp.body.disputed).toBe(true);

    // Tenant modifies BOTH Item B AND previously accepted Item A, then resubmits
    await new Promise((r) => setTimeout(r, 15));
    expect((await patch(tenant, `/api/items/${itemA}`).send({ condition: "damaged" })).status).toBe(200);
    expect((await patch(tenant, `/api/items/${itemB}`).send({ condition: "fair" })).status).toBe(200);
    await post(tenant, `/api/tenancies/${tenancyId}/submit-checklist`);

    // Owner accepts Item B — record MUST NOT lock yet because Item A was modified after owner's acceptance!
    const acceptB = await post(owner, `/api/items/${itemB}/respond`).send({ action: "accept" });
    expect(acceptB.body.locked).toBe(false);

    // Once Owner re-accepts modified Item A (or clicks Accept all reviewed), record locks and notifies BOTH!
    const bulkAccept = await post(owner, `/api/tenancies/${tenancyId}/accept-all-reviewed`);
    expect(bulkAccept.status).toBe(200);
    expect(bulkAccept.body.locked).toBe(true);

    const [ownerNotifs, tenantNotifs] = await Promise.all([
      get(owner, "/api/notifications"),
      get(tenant, "/api/notifications"),
    ]);
    expect(
      ownerNotifs.body.notifications.some(
        (n: { tenancyId?: string; title?: string }) =>
          n.tenancyId === tenancyId && String(n.title).includes("locked"),
      ),
    ).toBe(true);
    expect(
      tenantNotifs.body.notifications.some(
        (n: { tenancyId?: string; title?: string }) =>
          n.tenancyId === tenancyId && String(n.title).includes("locked"),
      ),
    ).toBe(true);
  });

  it("supports multi-item dispute + Accept all reviewed + tenant comment & resubmit + final lock", async () => {
    const { tenancyId } = await makeJoinedTenancy();
    const room = await post(tenant, `/api/tenancies/${tenancyId}/rooms`).send({ name: "Kitchen" });
    const rid = room.body.room.id as string;
    const i1 = (await post(tenant, `/api/rooms/${rid}/items`).send({ name: "Sink", condition: "good" })).body.item.id;
    const i2 = (await post(tenant, `/api/rooms/${rid}/items`).send({ name: "Tiles", condition: "excellent" })).body
      .item.id;
    const i3 = (await post(tenant, `/api/rooms/${rid}/items`).send({ name: "Cabinet", condition: "good" })).body.item
      .id;

    await post(tenant, `/api/tenancies/${tenancyId}/submit-checklist`);

    // Owner disputes Item 1 with comment, then uses [Accept all reviewed] for remaining items
    const disp = await post(owner, `/api/items/${i1}/respond`).send({
      action: "dispute",
      note: "Tap drips slightly — please update photo/note",
    });
    expect(disp.status).toBe(200);
    expect(disp.body.disputed).toBe(true);

    // Disputed item cannot be accepted before tenant fixes & resubmits
    expect((await post(owner, `/api/items/${i1}/respond`).send({ action: "accept" })).status).toBe(409);

    // [Accept all reviewed] accepts i2 and i3 while leaving i1 disputed (does NOT lock yet!)
    const bulk = await post(owner, `/api/tenancies/${tenancyId}/accept-all-reviewed`);
    expect(bulk.status).toBe(200);
    expect(bulk.body.acceptedCount).toBe(2);
    expect(bulk.body.locked).toBe(false);
    expect(bulk.body.disputedRemaining).toBe(1);

    const chkMid = await get(owner, `/api/tenancies/${tenancyId}/checklist`);
    const itemsMid = chkMid.body.rooms[0].items as Array<{ id: string; latestOwnerResponse?: { status: string } }>;
    expect(itemsMid.find((x) => x.id === i1)?.latestOwnerResponse?.status).toBe("disputed");
    expect(itemsMid.find((x) => x.id === i2)?.latestOwnerResponse?.status).toBe("accepted");
    expect(itemsMid.find((x) => x.id === i3)?.latestOwnerResponse?.status).toBe("accepted");

    // Tenant adds comment, updates disputed item, and resubmits
    await new Promise((r) => setTimeout(r, 15));
    expect(
      (await post(tenant, `/api/items/${i1}/comments`).send({ text: "Updated note and photo for sink tap", phase: "move_in" }))
        .status,
    ).toBe(201);
    expect((await patch(tenant, `/api/items/${i1}`).send({ condition: "fair", note: "Minor tap drip noted" })).status).toBe(
      200,
    );
    expect((await post(tenant, `/api/tenancies/${tenancyId}/submit-checklist`)).status).toBe(200);

    // Owner accepts i1 -> locks permanently!
    const finalAccept = await post(owner, `/api/items/${i1}/respond`).send({ action: "accept" });
    expect(finalAccept.status).toBe(200);
    expect(finalAccept.body.locked).toBe(true);
  });
});

describe("move-out, AI & manual comparison, chat, notifications, history, deductions & PDF", () => {
  let tenancyId: string;
  let itemId: string;
  let moveInPhotoId: string;
  let moveOutPhotoId: string;
  let d1: string;

  const realFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = realFetch;
    (env as Record<string, unknown>).GEMINI_API_KEY = undefined;
  });

  beforeAll(async () => {
    ({ tenancyId } = await makeJoinedTenancy(1000)); // ₹1,000 = 100,000 paise
    ({ itemId } = await submitChecklist(tenancyId));

    // Seed an accepted move-in photo record in Firestore
    moveInPhotoId = `photo-in-${Date.now()}`;
    await getDb().collection("photos").doc(moveInPhotoId).set({
      id: moveInPhotoId,
      itemId,
      tenancyId,
      phase: "move_in",
      cloudinaryPublicId: "rentproof/test/in",
      sha256: "a".repeat(64),
      contentType: "image/jpeg",
      byteSize: 1024,
      uploadedAt: new Date().toISOString(),
      uploadedBy: tenant.uid,
    });

    await post(owner, `/api/items/${itemId}/respond`).send({ action: "accept" }); // locks

    // Outsider AND owner cannot start move-out — only tenant starts move-out
    expect((await post(outsider, `/api/tenancies/${tenancyId}/start-move-out`).send({})).status).toBe(403);
    expect((await post(owner, `/api/tenancies/${tenancyId}/start-move-out`).send({})).status).toBe(403);

    // Bad move-out date before move-in rejected
    expect(
      (await post(tenant, `/api/tenancies/${tenancyId}/start-move-out`).send({ actualMoveOutDate: "2025-01-01" }))
        .status,
    ).toBe(400);

    const start = await post(tenant, `/api/tenancies/${tenancyId}/start-move-out`).send({
      actualMoveOutDate: "2026-12-01",
    });
    expect(start.status).toBe(200);

    // Seed a move-out photo record for comparison tests
    moveOutPhotoId = `photo-out-${Date.now()}`;
    await getDb().collection("photos").doc(moveOutPhotoId).set({
      id: moveOutPhotoId,
      itemId,
      tenancyId,
      phase: "move_out",
      cloudinaryPublicId: "rentproof/test/out",
      sha256: "b".repeat(64),
      contentType: "image/jpeg",
      byteSize: 1200,
      uploadedAt: new Date().toISOString(),
      uploadedBy: tenant.uid,
    });
  });

  it("reports 'AI is not set up yet' when AI key is missing, and handles AI failure + success safely", async () => {
    // 1. Missing AI key -> exact message "AI is not set up yet"
    const statusMissing = await get(tenant, `/api/tenancies/${tenancyId}/ai-status`);
    expect(statusMissing.status).toBe(200);
    expect(statusMissing.body.configured).toBe(false);
    expect(statusMissing.body.message).toBe("AI is not set up yet");

    const compareMissing = await post(tenant, `/api/tenancies/${tenancyId}/compare`).send({
      moveInPhotoId,
      moveOutPhotoId,
      consent: true,
    });
    expect(compareMissing.status).toBe(503);
    expect(compareMissing.body.error).toBe("AI is not set up yet");

    // Without consent -> 400 validation error
    const noConsent = await post(tenant, `/api/tenancies/${tenancyId}/compare`).send({
      moveInPhotoId,
      moveOutPhotoId,
      consent: false,
    });
    expect(noConsent.status).toBe(400);

    // 2. Manual comparison ALWAYS works even without AI keys
    const manual = await post(tenant, `/api/items/${itemId}/manual-compare`).send({
      changeType: "possible_change",
      note: "Slight new mark near lower socket",
    });
    expect(manual.status).toBe(201);

    // 3. Configure temporary test Gemini key + mock upstream failure (500) -> returns 502 without losing manual note
    (env as Record<string, unknown>).AI_PROVIDER = "gemini";
    (env as Record<string, unknown>).GEMINI_API_KEY = "fake-test-gemini-key";
    (env as Record<string, unknown>).CLOUDINARY_CLOUD_NAME = "demo";
    (env as Record<string, unknown>).CLOUDINARY_API_KEY = "123";
    (env as Record<string, unknown>).CLOUDINARY_API_SECRET = "secret";

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("res.cloudinary.com")) {
        return new Response(Buffer.from([0xff, 0xd8, 0xff, 0xd9]), {
          status: 200,
          headers: { "Content-Type": "image/jpeg" },
        });
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response("upstream error", { status: 500 });
      }
      return realFetch(input, init);
    }) as typeof fetch;

    const failedAI = await post(tenant, `/api/tenancies/${tenancyId}/compare`).send({
      moveInPhotoId,
      moveOutPhotoId,
      consent: true,
    });
    expect(failedAI.status).toBe(502);
    expect(failedAI.body.code).toBe("AI_API_ERROR");

    // Manual note is still safe
    const afterFail = await get(tenant, `/api/tenancies/${tenancyId}/comparisons`);
    expect(afterFail.body.comparisons[itemId].latestManual.note).toBe("Slight new mark near lower socket");

    // 4. Mock successful multimodal Gemini call and verify inline_data base64 is sent
    let sawInlineData = false;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("res.cloudinary.com")) {
        return new Response(Buffer.from([0xff, 0xd8, 0xff, 0xd9]), {
          status: 200,
          headers: { "Content-Type": "image/jpeg" },
        });
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        const bodyStr = String(init?.body ?? "");
        sawInlineData = bodyStr.includes("inline_data");
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        changeType: "possible_change",
                        description: "Faint dark mark visible near bottom corner.",
                        location: "Bottom-left corner",
                        confidence: 0.82,
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return realFetch(input, init);
    }) as typeof fetch;

    const okAI = await post(tenant, `/api/tenancies/${tenancyId}/compare`).send({
      moveInPhotoId,
      moveOutPhotoId,
      consent: true,
    });
    expect(okAI.status).toBe(200);
    expect(sawInlineData).toBe(true);
    expect(okAI.body.result.isSuggestion).toBe(true);
    expect(okAI.body.result.changeType).toBe("possible_change");
  });

  it("records owner & tenant comparison decisions and comments (append-only) and blocks outsiders", async () => {
    expect(
      (await post(outsider, `/api/items/${itemId}/comparison-decision`).send({ decision: "agree" })).status,
    ).toBe(403);

    const ownerDec = await post(owner, `/api/items/${itemId}/comparison-decision`).send({
      decision: "agree",
      note: "Matches what I saw during inspection",
    });
    expect(ownerDec.status).toBe(201);

    const tenantDec = await post(tenant, `/api/items/${itemId}/comparison-decision`).send({
      decision: "disagree",
      note: "That mark is a shadow from the socket",
    });
    expect(tenantDec.status).toBe(201);

    const cmpComment = await post(tenant, `/api/items/${itemId}/comments`).send({
      text: "Happy to wipe and re-photograph if needed.",
      phase: "comparison",
    });
    expect(cmpComment.status).toBe(201);

    const list = await get(owner, `/api/tenancies/${tenancyId}/comparisons`);
    expect(list.status).toBe(200);
    expect(list.body.comparisons[itemId].ownerDecision.decision).toBe("agree");
    expect(list.body.comparisons[itemId].tenantDecision.decision).toBe("disagree");
    expect(list.body.comparisons[itemId].comments).toHaveLength(1);
  });

  it("enforces deduction permissions, blocks double responses, and computes over-deposit & unresolved balances", async () => {
    const mk = (description: string, amountPaise: number) =>
      post(owner, `/api/tenancies/${tenancyId}/deductions`).send({ description, amountPaise, reason: "Test reason" });

    expect((await mk("Excess wear", 110000)).status).toBe(201); // ₹1,100 > ₹1,000 deposit
    d1 = (await mk("Broken chair", 30000)).body.deduction.id;
    expect((await mk("Wall repaint", 50000)).status).toBe(201); // stays 'proposed'

    // Outsider & tenant cannot propose deductions; owner cannot respond
    expect(
      (await post(outsider, `/api/tenancies/${tenancyId}/deductions`).send({ description: "X", amountPaise: 100, reason: "Y" }))
        .status,
    ).toBe(403);
    expect(
      (await post(tenant, `/api/tenancies/${tenancyId}/deductions`).send({ description: "X", amountPaise: 100, reason: "Y" }))
        .status,
    ).toBe(403);
    expect((await post(owner, `/api/deductions/${d1}/respond`).send({ action: "accept" })).status).toBe(403);

    const res = await get(tenant, `/api/tenancies/${tenancyId}/settlement`);
    const excess = res.body.deductions.find((d: { description: string }) => d.description === "Excess wear");
    expect((await post(tenant, `/api/deductions/${excess.id}/respond`).send({ action: "accept" })).status).toBe(200);
    expect(
      (await post(tenant, `/api/deductions/${d1}/respond`).send({ action: "dispute", note: "Chair was already worn" }))
        .status,
    ).toBe(200);

    // Double submission on already-responded deduction is rejected (never overwrites!)
    expect((await post(tenant, `/api/deductions/${d1}/respond`).send({ action: "accept" })).status).toBe(409);

    const res2 = await get(owner, `/api/tenancies/${tenancyId}/settlement`);
    const s2 = res2.body.summary;
    expect(s2.depositPaise).toBe(100000);
    expect(s2.acceptedDeductionsPaise).toBe(110000);
    expect(s2.disputedDeductionsPaise).toBe(30000);
    expect(s2.proposedDeductionsPaise).toBe(50000);
    expect(s2.balancePaise).toBe(-10000);
    expect(s2.deductionsAboveDepositPaise).toBe(10000);
    expect(s2.hasUnresolvedDisputes).toBe(true);
  });

  it("enforces chat permissions, refuses legal advice, and answers tenancy status & balance read-only", async () => {
    expect(
      (await post(outsider, `/api/tenancies/${tenancyId}/chat`).send({ message: "What is the balance?" })).status,
    ).toBe(403);
    expect(
      (await post(outsider, `/api/chat`).send({ message: "What is the balance?", tenancyId })).status,
    ).toBe(403);

    const legal = await post(tenant, `/api/tenancies/${tenancyId}/chat`).send({
      message: "Can I sue the landlord in court for eviction?",
    });
    expect(legal.status).toBe(200);
    expect(legal.body.message.toLowerCase()).toContain("cannot");
    expect(legal.body.message.toLowerCase()).toContain("legal advice");

    const bal = await post(tenant, `/api/tenancies/${tenancyId}/chat`).send({
      message: "What is my current balance?",
    });
    expect(bal.status).toBe(200);
    expect(bal.body.message).toContain("1,000.00");
    expect(bal.body.message).toContain("1,100.00");
  });

  it("delivers in-app notifications, append-only activity history, and settlement PDF with AI & human decisions", async () => {
    // Notifications created for owner and tenant
    const ownerNotifs = await get(owner, "/api/notifications");
    expect(ownerNotifs.status).toBe(200);
    expect(ownerNotifs.body.notifications.length).toBeGreaterThan(0);
    expect(ownerNotifs.body.unreadCount).toBeGreaterThan(0);

    const firstId = ownerNotifs.body.notifications[0].id;
    // Outsider cannot mark owner's notification read
    expect((await post(outsider, `/api/notifications/${firstId}/read`)).status).toBe(403);
    expect((await post(owner, `/api/notifications/${firstId}/read`)).status).toBe(200);
    expect((await post(owner, "/api/notifications/read-all")).status).toBe(200);

    // Activity history works for members and blocks outsiders
    expect((await get(outsider, `/api/tenancies/${tenancyId}/history`)).status).toBe(403);
    const hist = await get(owner, `/api/tenancies/${tenancyId}/history`);
    expect(hist.status).toBe(200);
    expect(hist.body.auditLog.length).toBeGreaterThan(5);

    // Settlement PDF includes AI suggestion + Owner & Tenant human decisions + balance
    expect((await get(outsider, `/api/tenancies/${tenancyId}/settlement.pdf`)).status).toBe(403);
    const pdf = await get(owner, `/api/tenancies/${tenancyId}/settlement.pdf`).buffer(true);
    expect(pdf.status).toBe(200);
    expect(pdf.headers["content-type"]).toContain("application/pdf");
    const pdfBuf = Buffer.isBuffer(pdf.body) ? pdf.body : Buffer.from(pdf.text ?? "", "binary");
    expect(pdfBuf.subarray(0, 5).toString()).toBe("%PDF-");

    const pdfText = extractPdfText(pdfBuf);
    expect(pdfText).toContain("AI suggestion: Possible change");
    expect(pdfText).toContain("Owner decision: Agreed");
    expect(pdfText).toContain("Tenant decision: Disagreed");
    expect(pdfText).toContain("Deductions above deposit");
  });
});
