import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type { FormEvent, ReactNode } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";

const API_KEY_STORAGE = "eds_api_key";
const SESSION_UNLOCK_FLAG = "eds_session_unlocked";

export type RoleOption = "admin" | "analyst" | "auditor";
export type GateStatus = "checking" | "open" | "locked" | "authenticated" | "error";

type AuthStatusResponse = {
  rbac_enabled?: boolean;
  role?: string | null;
  permissions?: string[];
};

type VerifyResult = {
  ok: boolean;
  status: GateStatus;
  rbacEnabled: boolean;
  role: string;
  permissions: string[];
  error: string;
};

type PendingMismatch = {
  key: string;
  actualRole: string;
  expectedRole: RoleOption;
  permissions: string[];
};

interface AuthContextValue {
  status: GateStatus;
  rbacEnabled: boolean;
  role: string;
  permissions: string[];
  errorMsg: string;
  openRoleModal: (preferredRole?: RoleOption) => void;
  lockSession: () => void;
  refreshAuth: () => Promise<void>;
}

const ROLE_CARDS: Array<{
  id: RoleOption;
  title: string;
  tagline: string;
  desc: string;
  activeClass: string;
  chipClass: string;
}> = [
  {
    id: "admin",
    title: "Admin",
    tagline: "Full Access",
    desc: "Sources, scans, policy rules, recovery execution, jobs & reports.",
    activeClass: "border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20",
    chipClass: "bg-blue-100 text-blue-700",
  },
  {
    id: "analyst",
    title: "Analyst",
    tagline: "Scan & Triage",
    desc: "Inventory, search, duplicates, compliance triage & exports.",
    activeClass: "border-sky-500 bg-sky-50/70 ring-2 ring-sky-500/20",
    chipClass: "bg-sky-100 text-sky-700",
  },
  {
    id: "auditor",
    title: "Auditor",
    tagline: "Read-Only",
    desc: "Audit logs, compliance dashboards, scan runs & report views.",
    activeClass: "border-amber-500 bg-amber-50/70 ring-2 ring-amber-500/20",
    chipClass: "bg-amber-100 text-amber-800",
  },
];

const AuthContext = createContext<AuthContextValue>({
  status: "checking",
  rbacEnabled: false,
  role: "",
  permissions: [],
  errorMsg: "",
  openRoleModal: () => {},
  lockSession: () => {},
  refreshAuth: async () => {},
});

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}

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

function toRoleOption(roleName: string): RoleOption {
  const lower = roleName.toLowerCase();
  if (lower === "analyst" || lower === "auditor") return lower;
  return "admin";
}

function formatRoleLabel(roleName: string): string {
  if (!roleName) return "Unknown";
  return roleName.charAt(0).toUpperCase() + roleName.slice(1).toLowerCase();
}

export default function ApiKeyGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<GateStatus>("checking");
  const [rbacEnabled, setRbacEnabled] = useState(false);
  const [role, setRole] = useState("");
  const [permissions, setPermissions] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState("");
  const [sessionKey, setSessionKey] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedRole, setSelectedRole] = useState<RoleOption>("admin");
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");
  const [modalNotice, setModalNotice] = useState("");
  const [pendingMismatch, setPendingMismatch] = useState<PendingMismatch | null>(
    null
  );

  const verifyKey = useCallback(async (candidateKey: string): Promise<VerifyResult> => {
    const apiBase = getApiBase();
    const headers: Record<string, string> = {};
    if (candidateKey) {
      headers["X-API-Key"] = candidateKey;
    }

    try {
      const res = await fetch(`${apiBase}/auth/status`, {
        headers,
        cache: "no-store",
      });

      if (res.status === 401) {
        return {
          ok: false,
          status: "locked",
          rbacEnabled: true,
          role: "",
          permissions: [],
          error: candidateKey
            ? "Invalid API key. Please verify the key and try again."
            : "",
        };
      }

      if (res.status === 403) {
        return {
          ok: false,
          status: "locked",
          rbacEnabled: true,
          role: "",
          permissions: [],
          error: "This API key does not have permission to access this resource.",
        };
      }

      if (!res.ok) {
        return {
          ok: false,
          status: "error",
          rbacEnabled: false,
          role: "",
          permissions: [],
          error: `Authentication check failed (HTTP ${res.status}). Please inspect server logs.`,
        };
      }

      const data = (await res.json()) as AuthStatusResponse;
      const perms = Array.isArray(data.permissions) ? data.permissions : [];

      if (data.rbac_enabled === false) {
        return {
          ok: true,
          status: "open",
          rbacEnabled: false,
          role: data.role || "admin",
          permissions: perms,
          error: "",
        };
      }

      if (!data.role) {
        return {
          ok: false,
          status: "locked",
          rbacEnabled: true,
          role: "",
          permissions: [],
          error: candidateKey
            ? "Invalid API key. Please verify the key and try again."
            : "",
        };
      }

      return {
        ok: true,
        status: "authenticated",
        rbacEnabled: true,
        role: data.role,
        permissions: perms,
        error: "",
      };
    } catch {
      return {
        ok: false,
        status: "error",
        rbacEnabled: false,
        role: "",
        permissions: [],
        error:
          "Unable to reach the authentication service (/api/v1/auth/status). Verify that the backend server is running.",
      };
    }
  }, []);

  const checkInitialAuth = useCallback(async () => {
    setStatus("checking");
    setErrorMsg("");

    // Clear stale localStorage key in a fresh tab so the fetch interceptor never leaks it
    const unlocked = isSessionUnlocked();
    if (!unlocked) {
      clearStoredKey();
    }
    const candidate = unlocked ? readStoredKey() : "";

    const result = await verifyKey(candidate);

    if (!result.ok && result.status === "locked") {
      clearSessionUnlocked();
      if (candidate) {
        clearStoredKey();
      }
    }

    setStatus(result.status);
    setRbacEnabled(result.rbacEnabled);
    setRole(result.role);
    setPermissions(result.permissions);
    setErrorMsg(result.error);
  }, [verifyKey]);

  useEffect(() => {
    void checkInitialAuth();
  }, [checkInitialAuth]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  const openRoleModal = useCallback(
    (preferredRole?: RoleOption) => {
      setSelectedRole(preferredRole || (role ? toRoleOption(role) : "admin"));
      setKeyInput("");
      setShowKey(false);
      setModalError("");
      setModalNotice("");
      setPendingMismatch(null);
      setModalOpen(true);
    },
    [role]
  );

  const commitAuthenticatedSession = useCallback(
    (trimmedKey: string, nextRole: string, nextPerms: string[]) => {
      saveStoredKey(trimmedKey);
      markSessionUnlocked();
      setStatus("authenticated");
      setRbacEnabled(true);
      setRole(nextRole);
      setPermissions(nextPerms);
      setErrorMsg("");
      setKeyInput("");
      setShowKey(false);
      setModalError("");
      setModalNotice("");
      setPendingMismatch(null);
      setModalOpen(false);
      setSessionKey((prev) => prev + 1);
    },
    []
  );

  const handleApplyKey = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = keyInput.trim();
    if (!trimmed) {
      setModalError(`Please enter the ${formatRoleLabel(selectedRole)} API key.`);
      return;
    }

    setSubmitting(true);
    setModalError("");
    setModalNotice("");
    setPendingMismatch(null);

    const result = await verifyKey(trimmed);
    setSubmitting(false);

    if (!result.ok) {
      setModalError(result.error || "Invalid API key.");
      return;
    }

    if (result.status === "open") {
      setRbacEnabled(false);
      setRole(result.role);
      setPermissions(result.permissions);
      setKeyInput("");
      setModalNotice(
        `RBAC is currently disabled on this environment (Open mode). All actions operate under the '${formatRoleLabel(
          result.role
        )}' role. Key-based access enforcement applies when RBAC is enabled.`
      );
      return;
    }

    if (result.role.toLowerCase() !== selectedRole.toLowerCase()) {
      setPendingMismatch({
        key: trimmed,
        actualRole: result.role,
        expectedRole: selectedRole,
        permissions: result.permissions,
      });
      return;
    }

    commitAuthenticatedSession(trimmed, result.role, result.permissions);
  };

  const lockSession = useCallback(() => {
    clearStoredKey();
    clearSessionUnlocked();
    setRole("");
    setPermissions([]);
    setKeyInput("");
    setShowKey(false);
    setModalError("");
    setModalNotice("");
    setPendingMismatch(null);
    setErrorMsg("");
    setModalOpen(false);
    setStatus("locked");
    setSessionKey((prev) => prev + 1);
  }, []);

  const authValue: AuthContextValue = {
    status,
    rbacEnabled,
    role,
    permissions,
    errorMsg,
    openRoleModal,
    lockSession,
    refreshAuth: checkInitialAuth,
  };

  return (
    <AuthContext.Provider value={authValue}>
      <div key={sessionKey} className="h-full">
        {children}
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4"
          onClick={() => setModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="eds-role-modal-title"
        >
          <div
            className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden eds-fade-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="px-6 py-4 flex items-start justify-between gap-3 border-b border-white/10 text-white"
              style={{
                background:
                  "linear-gradient(135deg, #060e1f 0%, #0b1b3a 65%, #11264e 100%)",
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-400/30 text-blue-300 inline-flex items-center justify-center shrink-0">
                  {status === "locked" ? (
                    <Lock className="w-5 h-5" />
                  ) : (
                    <ShieldCheck className="w-5 h-5" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2
                      id="eds-role-modal-title"
                      className="text-base font-bold tracking-tight"
                    >
                      Role &amp; Access Control
                    </h2>
                    <span
                      className={`text-[10.5px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                        rbacEnabled
                          ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/40"
                          : "bg-amber-500/20 text-amber-200 border-amber-400/40"
                      }`}
                    >
                      {status === "error"
                        ? "Offline"
                        : rbacEnabled
                        ? "RBAC Enforced"
                        : "Open Mode"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Select a role and verify your API key to switch permissions (Admin, Analyst, or Auditor).
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close role dialog"
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-slate-500">Current Role:</span>
                  <span className="font-bold text-slate-900">
                    {status === "locked"
                      ? "Locked (API key required)"
                      : status === "error"
                      ? "Unavailable"
                      : formatRoleLabel(role)}
                  </span>
                </div>

                {permissions.length > 0 && status !== "locked" && (
                  <div className="flex flex-wrap gap-1">
                    {permissions.map((perm) => (
                      <span
                        key={perm}
                        className="rounded-md bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600"
                      >
                        {perm}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {status === "error" && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start justify-between gap-3 text-xs text-rose-800">
                  <div className="flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    <span>{errorMsg}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void checkInitialAuth()}
                    className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Retry
                  </button>
                </div>
              )}

              {!rbacEnabled && status === "open" && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
                  RBAC is currently disabled (<strong>EDS_RBAC_ENABLED=false</strong>),
                  so full <strong>Admin</strong> permissions are active without an API
                  key. Configure RBAC environment variables to enforce role restrictions.
                </div>
              )}

              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                  1. Select Role
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {ROLE_CARDS.map((card) => {
                    const isSelected = selectedRole === card.id;
                    const isCurrent =
                      (status === "authenticated" || status === "open") &&
                      role.toLowerCase() === card.id;

                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => {
                          setSelectedRole(card.id);
                          setModalError("");
                          setModalNotice("");
                          setPendingMismatch(null);
                        }}
                        className={`rounded-xl border p-3 text-left transition ${
                          isSelected
                            ? card.activeClass
                            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-sm font-bold text-slate-900">
                            {card.title}
                          </span>
                          {isCurrent && (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          )}
                        </div>
                        <span
                          className={`inline-block mt-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${card.chipClass}`}
                        >
                          {card.tagline}
                        </span>
                        <p className="mt-2 text-[11px] leading-snug text-slate-600">
                          {card.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <form onSubmit={(e) => void handleApplyKey(e)} className="space-y-3">
                <div>
                  <label
                    htmlFor="eds-role-api-key"
                    className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-blue-600" />
                    2. Enter {formatRoleLabel(selectedRole)} X-API-Key
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="eds-role-api-key"
                      type={showKey ? "text" : "password"}
                      value={keyInput}
                      onChange={(e) => {
                        setKeyInput(e.target.value);
                        setModalError("");
                        setPendingMismatch(null);
                      }}
                      placeholder={`Enter ${formatRoleLabel(selectedRole)} API key...`}
                      autoComplete="off"
                      className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((prev) => !prev)}
                      className="eds-btn-surface h-[42px] px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700"
                    >
                      {showKey ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          Hide
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          Show
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {modalError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                    {modalError}
                  </div>
                )}

                {modalNotice && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    {modalNotice}
                  </div>
                )}

                {pendingMismatch && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      This API key belongs to the{" "}
                      <strong>{formatRoleLabel(pendingMismatch.actualRole)}</strong>{" "}
                      role, not{" "}
                      <strong>
                        {formatRoleLabel(pendingMismatch.expectedRole)}
                      </strong>
                      .
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        commitAuthenticatedSession(
                          pendingMismatch.key,
                          pendingMismatch.actualRole,
                          pendingMismatch.permissions
                        )
                      }
                      className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
                    >
                      Continue as {formatRoleLabel(pendingMismatch.actualRole)}
                    </button>
                  </div>
                )}

                <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100">
                  <div>
                    {status === "authenticated" && (
                      <button
                        type="button"
                        onClick={lockSession}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Lock Session
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="eds-btn-surface rounded-xl px-4 py-2 text-xs font-semibold text-slate-700"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="eds-btn-primary rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
                    >
                      {submitting
                        ? "Verifying..."
                        : `Verify & Use ${formatRoleLabel(selectedRole)}`}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
}