/** The only way the frontend talks to the backend. Same-origin /api. */

export class ApiClientError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public data?: unknown,
  ) {
    super(message);
  }
}

function getCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
}

export async function api<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  // Double-submit CSRF: echo the readable rp_csrf cookie back as a header.
  const csrf = getCookie("rp_csrf");
  if (csrf) headers["x-csrf-token"] = csrf;

  const res = await fetch(`/api${path}`, {
    method: opts.method ?? "GET",
    headers,
    credentials: "include", // send the HttpOnly session cookie
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiClientError(
      res.status,
      String(data.code ?? "ERROR"),
      String(data.error ?? "Something went wrong"),
      data,
    );
  }
  return data as T;
}
