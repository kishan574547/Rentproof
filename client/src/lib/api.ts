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

// ── Slow Render cold-start wake state ────────────────────────────
export interface ServerWakeState {
  waking: boolean;
  retrying: boolean;
  failed: boolean;
}

type WakeListener = (state: ServerWakeState) => void;

const wakeListeners = new Set<WakeListener>();
let wakeState: ServerWakeState = { waking: false, retrying: false, failed: false };

function setWakeState(patch: Partial<ServerWakeState>) {
  const next = { ...wakeState, ...patch };
  if (
    next.waking === wakeState.waking &&
    next.retrying === wakeState.retrying &&
    next.failed === wakeState.failed
  ) {
    return;
  }
  wakeState = next;
  wakeListeners.forEach((fn) => fn(wakeState));
}

export function getServerWakeState(): ServerWakeState {
  return wakeState;
}

export function subscribeServerWake(listener: WakeListener): () => void {
  wakeListeners.add(listener);
  listener(wakeState);
  return () => {
    wakeListeners.delete(listener);
  };
}

export async function retryWakeServer(): Promise<boolean> {
  setWakeState({ waking: true, retrying: true, failed: false });
  try {
    const res = await fetch("/api/health", { credentials: "include" });
    if (res.ok) {
      setWakeState({ waking: false, retrying: false, failed: false });
      window.dispatchEvent(new Event("rp:server-awake"));
      return true;
    }
    setWakeState({ waking: true, retrying: false, failed: true });
    return false;
  } catch {
    setWakeState({ waking: true, retrying: false, failed: true });
    return false;
  }
}

function getCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
}

const SLOW_START_THRESHOLD_MS = 3500;

function isGatewayWakeFailure(status: number, hasAppCode: boolean): boolean {
  if (status === 502 || status === 504) return true;
  if (status === 503 && !hasAppCode) return true;
  return false;
}

export async function api<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const method = opts.method ?? "GET";
  const isSafeRetry = method === "GET";
  const maxAttempts = isSafeRetry ? 3 : 1;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const csrf = getCookie("rp_csrf");
    if (csrf) headers["x-csrf-token"] = csrf;

    const slowTimer = window.setTimeout(() => {
      setWakeState({ waking: true, failed: false });
    }, SLOW_START_THRESHOLD_MS);

    try {
      const res = await fetch(`/api${path}`, {
        method,
        headers,
        credentials: "include",
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        signal: opts.signal,
      });
      window.clearTimeout(slowTimer);

      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const hasAppCode = typeof data.code === "string" && data.code.length > 0;

      if (!res.ok) {
        if (isGatewayWakeFailure(res.status, hasAppCode)) {
          if (attempt + 1 < maxAttempts) {
            setWakeState({ waking: true, retrying: true, failed: false });
            await new Promise((r) => setTimeout(r, (attempt + 1) * 2500));
            continue;
          }
          setWakeState({ waking: true, retrying: false, failed: true });
          throw new ApiClientError(
            res.status,
            "SERVER_WAKING",
            "Server is waking up — please wait a few seconds and click Retry.",
            data,
          );
        }

        // Unstructured 404 (no JSON error code) comes from Render/Vercel routing when the backend service is down or URL mismatches
        if (res.status === 404 && !hasAppCode) {
          setWakeState({ waking: false, retrying: false, failed: false });
          throw new ApiClientError(
            404,
            "BACKEND_UNREACHABLE",
            "Cannot reach the backend API (404). Check that the Render web service is live and its .onrender.com URL matches client/vercel.json.",
            data,
          );
        }

        // Normal application error (401, 403, 404, 409, 410, 503 AI_NOT_CONFIGURED, etc.) means server IS awake
        setWakeState({ waking: false, retrying: false, failed: false });
        throw new ApiClientError(
          res.status,
          String(data.code ?? "ERROR"),
          String(data.error ?? "Something went wrong"),
          data,
        );
      }

      setWakeState({ waking: false, retrying: false, failed: false });
      return data as T;
    } catch (err) {
      window.clearTimeout(slowTimer);
      if (err instanceof DOMException && err.name === "AbortError") {
        throw err;
      }
      if (err instanceof ApiClientError) {
        throw err;
      }

      // Network / cold-start timeout
      if (attempt + 1 < maxAttempts) {
        setWakeState({ waking: true, retrying: true, failed: false });
        await new Promise((r) => setTimeout(r, (attempt + 1) * 2500));
        continue;
      }
      setWakeState({ waking: true, retrying: false, failed: true });
      throw new ApiClientError(
        0,
        "SERVER_WAKING",
        "Server is waking up — free hosting can take 30–50 seconds after idle. Please retry.",
      );
    }
  }

  throw new ApiClientError(0, "SERVER_WAKING", "Server is waking up — please retry.");
}

export interface UploadProgressOptions {
  fields?: Record<string, string>;
  fileName?: string;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

/**
 * Multipart upload with real byte-level progress via XMLHttpRequest.
 * Sends HttpOnly session cookie + double-submit X-CSRF-Token header.
 */
export function uploadFileWithProgress<T = unknown>(
  path: string,
  file: Blob,
  opts: UploadProgressOptions = {},
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api${path}`);
    xhr.withCredentials = true;

    const csrf = getCookie("rp_csrf");
    if (csrf) xhr.setRequestHeader("x-csrf-token", csrf);

    if (opts.signal) {
      if (opts.signal.aborted) {
        xhr.abort();
        return reject(new DOMException("Upload aborted", "AbortError"));
      }
      opts.signal.addEventListener("abort", () => xhr.abort(), { once: true });
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && opts.onProgress) {
        const pct = Math.min(99, Math.max(1, Math.round((ev.loaded / ev.total) * 100)));
        opts.onProgress(pct);
      }
    };

    xhr.onload = () => {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(xhr.responseText || "{}") as Record<string, unknown>;
      } catch {
        data = {};
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        setWakeState({ waking: false, retrying: false, failed: false });
        opts.onProgress?.(100);
        resolve(data as T);
      } else {
        reject(
          new ApiClientError(
            xhr.status,
            String(data.code ?? "UPLOAD_ERROR"),
            String(data.error ?? "Upload failed"),
            data,
          ),
        );
      }
    };

    xhr.onerror = () => {
      setWakeState({ waking: true, retrying: false, failed: true });
      reject(new ApiClientError(0, "NETWORK_ERROR", "Network error during upload — check your connection and retry"));
    };

    xhr.onabort = () => {
      reject(new DOMException("Upload cancelled", "AbortError"));
    };

    const form = new FormData();
    const defaultName =
      file instanceof File && file.name
        ? file.name
        : file.type.startsWith("video/")
          ? "video.mp4"
          : "photo.jpg";
    form.append("file", file, opts.fileName ?? defaultName);
    for (const [k, v] of Object.entries(opts.fields ?? {})) {
      form.append(k, v);
    }

    xhr.send(form);
  });
}

export async function uploadFile<T = unknown>(
  path: string,
  file: Blob,
  fields?: Record<string, string>,
): Promise<T> {
  return uploadFileWithProgress<T>(path, file, { fields });
}
