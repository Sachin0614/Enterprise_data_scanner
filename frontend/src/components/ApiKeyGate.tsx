import { Fragment, useCallback, useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";

const API_KEY_STORAGE = "eds_api_key";
const SESSION_UNLOCK_FLAG = "eds_session_unlocked";

type GateStatus = "checking" | "open" | "locked" | "authenticated" | "error";

type AuthStatusResponse = {
  rbac_enabled?: boolean;
  role?: string | null;
  permissions?: string[];
};

type VerifyResult = {
  ok: boolean;
  status: GateStatus;
  role: string;
  error: string;
};

function getApiBase(): string {
  const envBase = (
    (import.meta as { env?: Record<string, string | undefined> }).env
      ?.VITE_API_BASE_URL || ""
  ).replace(/\/+$/, "");
  if (envBase) return envBase;
  if (typeof window !== "undefined" && window.location.port === "5173") {
    return "http://127.0.0.1:8000/api/v1";
  }
  return "/api/v1";
}

function readStoredKey(): string {
  try {
    return window.localStorage.getItem(API_KEY_STORAGE) || "";
  } catch {
    return "";
  }
}

function saveStoredKey(key: string): void {
  try {
    window.localStorage.setItem(API_KEY_STORAGE, key);
  } catch {
    // ignore storage errors
  }
}

function clearStoredKey(): void {
  try {
    window.localStorage.removeItem(API_KEY_STORAGE);
  } catch {
    // ignore storage errors
  }
}

function isSessionUnlocked(): boolean {
  try {
    return window.sessionStorage.getItem(SESSION_UNLOCK_FLAG) === "1";
  } catch {
    return false;
  }
}

function markSessionUnlocked(): void {
  try {
    window.sessionStorage.setItem(SESSION_UNLOCK_FLAG, "1");
  } catch {
    // ignore storage errors
  }
}

function clearSessionUnlocked(): void {
  try {
    window.sessionStorage.removeItem(SESSION_UNLOCK_FLAG);
  } catch {
    // ignore storage errors
  }
}

function roleBadgeClass(role: string): string {
  switch (role.toLowerCase()) {
    case "admin":
      return "bg-indigo-500/20 text-indigo-200 border-indigo-400/40";
    case "analyst":
      return "bg-sky-500/20 text-sky-200 border-sky-400/40";
    case "auditor":
      return "bg-amber-500/20 text-amber-200 border-amber-400/40";
    default:
      return "bg-slate-700 text-slate-200 border-slate-600";
  }
}

export default function ApiKeyGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<GateStatus>("checking");
  const [role, setRole] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [switchOpen, setSwitchOpen] = useState(false);
  const [sessionKey, setSessionKey] = useState(0);

  const verifyKey = useCallback(async (candidateKey: string): Promise<VerifyResult> => {
    const apiBase = getApiBase();
    const headers: Record<string, string> = {};
    if (candidateKey) {
      headers["X-API-Key"] = candidateKey;
    }

    try {
      const res = await fetch(`${apiBase}/auth/status`, { headers });

      if (res.status === 401) {
        return {
          ok: false,
          status: "locked",
          role: "",
          error: candidateKey ? "Invalid API key. Please check and try again." : "",
        };
      }

      if (res.status === 403) {
        return {
          ok: false,
          status: "locked",
          role: "",
          error: "This API key does not have access.",
        };
      }

      if (!res.ok) {
        return {
          ok: false,
          status: "error",
          role: "",
          error: `Auth check failed (HTTP ${res.status}). Check backend logs.`,
        };
      }

      const data = (await res.json()) as AuthStatusResponse;

      if (data.rbac_enabled === false) {
        return { ok: true, status: "open", role: data.role || "admin", error: "" };
      }

      if (!data.role) {
        return {
          ok: false,
          status: "locked",
          role: "",
          error: candidateKey ? "Invalid API key. Please check and try again." : "",
        };
      }

      return { ok: true, status: "authenticated", role: data.role, error: "" };
    } catch {
      return {
        ok: false,
        status: "error",
        role: "",
        error: "Cannot reach backend API (/api/v1/auth/status). Make sure the server is running.",
      };
    }
  }, []);

  const checkInitialAuth = useCallback(async () => {
    setStatus("checking");
    setErrorMsg("");

    const candidate = isSessionUnlocked() ? readStoredKey() : "";
    const result = await verifyKey(candidate);

    if (!result.ok && result.status === "locked") {
      clearSessionUnlocked();
      if (candidate) {
        clearStoredKey();
      }
    }

    setStatus(result.status);
    setRole(result.role);
    setErrorMsg(result.error);
  }, [verifyKey]);

  useEffect(() => {
    void checkInitialAuth();
  }, [checkInitialAuth]);

  const handleApplyKey = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = keyInput.trim();
    if (!trimmed) {
      setErrorMsg("Please enter an API key.");
      return;
    }

    setSubmitting(true);
    setErrorMsg("");
    const result = await verifyKey(trimmed);
    setSubmitting(false);

    if (result.ok) {
      saveStoredKey(trimmed);
      if (result.status === "authenticated") {
        markSessionUnlocked();
      }
      setStatus(result.status);
      setRole(result.role);
      setKeyInput("");
      setShowKey(false);
      setSwitchOpen(false);
      setSessionKey((prev) => prev + 1);
    } else {
      setErrorMsg(result.error || "Invalid API key.");
    }
  };

  const handleLock = () => {
    clearStoredKey();
    clearSessionUnlocked();
    setRole("");
    setKeyInput("");
    setShowKey(false);
    setSwitchOpen(false);
    setErrorMsg("");
    setStatus("locked");
  };

  if (status === "checking") {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-600">Checking access control...</div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wider text-red-600">
            Connection Error
          </div>
          <h1 className="mt-1 text-lg font-semibold text-slate-900">
            Enterprise Data Scanner
          </h1>
          <p className="mt-2 text-sm text-slate-600">{errorMsg}</p>
          <button
            type="button"
            onClick={() => void checkInitialAuth()}
            className="mt-5 w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (status === "locked") {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-7 shadow-xl">
          <div className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
            Enterprise Edition
          </div>
          <h1 className="mt-1 text-2xl font-bold text-white">Enterprise Scanner</h1>
          <p className="mt-1 text-sm text-slate-400">
            RBAC is enforced. Enter your API key (Admin, Analyst, or Auditor) to unlock.
          </p>

          <form onSubmit={(e) => void handleApplyKey(e)} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="eds-gate-api-key"
                className="block text-xs font-medium uppercase tracking-wide text-slate-300"
              >
                X-API-Key
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  id="eds-gate-api-key"
                  type={showKey ? "text" : "password"}
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="Paste your API key..."
                  autoFocus
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((prev) => !prev)}
                  className="shrink-0 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  {showKey ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting ? "Verifying..." : "Unlock Dashboard"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (status === "open") {
    return <Fragment key={sessionKey}>{children}</Fragment>;
  }

  return (
    <div className="flex flex-col min-h-screen">
      <div className="shrink-0 bg-slate-900 border-b border-slate-800 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold tracking-wide text-slate-300">RBAC</span>
          <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-300">
            ENFORCED
          </span>
          <span className={`rounded border px-2 py-0.5 font-semibold uppercase ${roleBadgeClass(role)}`}>
            Role: {role}
          </span>
          {errorMsg && <span className="text-red-300 font-medium">{errorMsg}</span>}
        </div>

        <div className="flex items-center gap-2">
          {switchOpen ? (
            <form onSubmit={(e) => void handleApplyKey(e)} className="flex items-center gap-1.5">
              <input
                type={showKey ? "text" : "password"}
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="Enter new API key..."
                className="w-48 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-slate-200 hover:bg-slate-700"
              >
                {showKey ? "Hide" : "Show"}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded bg-indigo-600 px-2.5 py-1 font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {submitting ? "..." : "Apply"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSwitchOpen(false);
                  setKeyInput("");
                  setErrorMsg("");
                }}
                className="rounded border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSwitchOpen(true);
                setErrorMsg("");
              }}
              className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 font-medium text-slate-200 hover:bg-slate-700"
            >
              Switch Key
            </button>
          )}
          <button
            type="button"
            onClick={handleLock}
            className="rounded border border-red-500/40 bg-red-500/10 px-2.5 py-1 font-medium text-red-200 hover:bg-red-500/20"
          >
            Lock
          </button>
        </div>
      </div>

      <div key={sessionKey} className="flex-1 min-h-0">
        {children}
      </div>
    </div>
  );
}