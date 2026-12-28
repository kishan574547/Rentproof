import request from "supertest";
import app from "../src/index";

/**
 * Test helpers. `agent` is a supertest agent that persists cookies
 * (including the HttpOnly session cookie). Every mutating request
 * must carry the X-CSRF-Token header echoing the rp_csrf cookie —
 * exactly like the browser client does.
 */

export interface TestUser {
  agent: ReturnType<typeof request.agent>;
  csrf: string;
  uid: string;
  email: string;
}

function csrfFrom(res: request.Response): string {
  const cookies = res.headers["set-cookie"] ?? [];
  for (const c of cookies) {
    const m = c.match(/rp_csrf=([^;]+)/);
    if (m) return decodeURIComponent(m[1]);
  }
  throw new Error("No rp_csrf cookie in response");
}

export async function signup(email: string, password = "password123", displayName = "Test User"): Promise<TestUser> {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/signup").send({ email, password, displayName });
  if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, csrf: csrfFrom(res), uid: res.body.user.uid, email };
}

export async function login(email: string, password = "password123"): Promise<TestUser> {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/login").send({ email, password });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, csrf: csrfFrom(res), uid: res.body.user.uid, email };
}

export const get = (u: TestUser, path: string) => u.agent.get(path);

/** Mutations must echo the CSRF cookie — these helpers add the header. */
export const post = (u: TestUser, path: string) => u.agent.post(path).set("x-csrf-token", u.csrf);
export const patch = (u: TestUser, path: string) => u.agent.patch(path).set("x-csrf-token", u.csrf);
export const del = (u: TestUser, path: string) => u.agent.delete(path).set("x-csrf-token", u.csrf);
