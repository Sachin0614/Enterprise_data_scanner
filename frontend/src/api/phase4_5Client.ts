import type {
  AuthStatusResponse,
  BackgroundJobCreateRequest,
  BackgroundJobPageResponse,
  BackgroundJobResponse,
  ExecutiveRiskDashboardResponse,
  FindingStatus,
  PiiScanRequest,
  PiiScanResponse,
  PolicyRuleCreate,
  PolicyRuleResponse,
  PolicyRuleUpdate,
  QueueQuarantineRequest,
  QueueQuarantineResponse,
  SensitiveFindingPageResponse,
  SensitiveFindingResponse,
} from "../types/phase4_5";

const API_KEY_STORAGE = "eds_api_key";
let fetchInterceptorInstalled = false;

export function getBackendOrigin(): string {
  const envUrl = (
    import.meta.env.VITE_API_BASE_URL as string | undefined
  )?.trim();
  if (envUrl) {
    return envUrl.replace(/\/api\/v1\/?$/, "").replace(/\/+$/, "");
  }
  if (typeof window !== "undefined" && window.location.port === "5173") {
    return "[http://127.0.0.1:8000](http://127.0.0.1:8000)";
  }
  return "";
}

function getApiBase(): string {
  const origin = getBackendOrigin();
  return origin ? `${origin}/api/v1` : "/api/v1";
}

const API_BASE = getApiBase();

export function getStoredApiKey(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(API_KEY_STORAGE) ?? "";
}

export function setStoredApiKey(key: string): void {
  if (typeof window === "undefined") return;
  const trimmed = key.trim();
  if (trimmed) {
    window.localStorage.setItem(API_KEY_STORAGE, trimmed);
  } else {
    window.localStorage.removeItem(API_KEY_STORAGE);
  }
}

export function installApiKeyFetchInterceptor(): void {
  if (typeof window === "undefined" || fetchInterceptorInstalled) return;
  fetchInterceptorInstalled = true;
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const apiKey = getStoredApiKey();
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
        ? input.toString()
        : input.url;

    if (apiKey && rawUrl.includes("/api/v1")) {
      const headers = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined)
      );
      if (!headers.has("X-API-Key")) {
        headers.set("X-API-Key", apiKey);
      }
      return nativeFetch(input, { ...init, headers });
    }
    return nativeFetch(input, init);
  };
}

function buildHeaders(extra?: HeadersInit): HeadersInit {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const apiKey = getStoredApiKey();
  if (apiKey) {
    headers["X-API-Key"] = apiKey;
  }
  if (extra && !Array.isArray(extra) && !(extra instanceof Headers)) {
    Object.assign(headers, extra);
  }
  return headers;
}

async function parseError(response: Response): Promise<string> {
  let detail = `Request failed (${response.status})`;
  try {
    const errBody = (await response.json()) as { detail?: string };
    if (errBody?.detail) detail = errBody.detail;
  } catch {
    // keep status fallback
  }
  return detail;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: buildHeaders(init?.headers),
  });

  if (!response.ok) {
    throw new Error(await parseError(response));
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  return requestJson<AuthStatusResponse>("/auth/status");
}

// --- Compliance & Risk ---

export async function fetchRiskDashboard(
  sourceId?: string
): Promise<ExecutiveRiskDashboardResponse> {
  const qs = sourceId ? `?source_id=${encodeURIComponent(sourceId)}` : "";
  return requestJson<ExecutiveRiskDashboardResponse>(
    `/compliance/risk-dashboard${qs}`
  );
}

export async function runComplianceScan(
  sourceId: string,
  payload: PiiScanRequest = {}
): Promise<PiiScanResponse> {
  return requestJson<PiiScanResponse>(
    `/sources/${encodeURIComponent(sourceId)}/compliance/scan`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchSensitiveFindings(params: {
  source_id?: string;
  severity?: string;
  finding_type?: string;
  status?: string;
  page?: number;
  page_size?: number;
} = {}): Promise<SensitiveFindingPageResponse> {
  const qs = new URLSearchParams();
  if (params.source_id) qs.set("source_id", params.source_id);
  if (params.severity) qs.set("severity", params.severity);
  if (params.finding_type) qs.set("finding_type", params.finding_type);
  if (params.status) qs.set("status", params.status);
  if (params.page) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return requestJson<SensitiveFindingPageResponse>(
    `/compliance/findings${suffix}`
  );
}

export async function updateFindingStatus(
  findingId: string,
  status: FindingStatus
): Promise<SensitiveFindingResponse> {
  return requestJson<SensitiveFindingResponse>(
    `/compliance/findings/${encodeURIComponent(findingId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }
  );
}

export async function queueAssetQuarantine(
  assetId: string,
  payload: QueueQuarantineRequest
): Promise<QueueQuarantineResponse> {
  return requestJson<QueueQuarantineResponse>(
    `/compliance/assets/${encodeURIComponent(assetId)}/quarantine`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

// --- Policy Rules ---

export async function fetchPolicyRules(): Promise<PolicyRuleResponse[]> {
  return requestJson<PolicyRuleResponse[]>("/compliance/rules");
}

export async function createPolicyRule(
  payload: PolicyRuleCreate
): Promise<PolicyRuleResponse> {
  return requestJson<PolicyRuleResponse>("/compliance/rules", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updatePolicyRule(
  ruleId: string,
  payload: PolicyRuleUpdate
): Promise<PolicyRuleResponse> {
  return requestJson<PolicyRuleResponse>(
    `/compliance/rules/${encodeURIComponent(ruleId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export async function deletePolicyRule(ruleId: string): Promise<void> {
  await requestJson<void>(
    `/compliance/rules/${encodeURIComponent(ruleId)}`,
    { method: "DELETE" }
  );
}

// --- Background Jobs ---

export async function enqueueBackgroundJob(
  payload: BackgroundJobCreateRequest
): Promise<BackgroundJobResponse> {
  return requestJson<BackgroundJobResponse>("/jobs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchBackgroundJobs(params: {
  source_id?: string;
  job_type?: string;
  status?: string;
  page?: number;
  page_size?: number;
} = {}): Promise<BackgroundJobPageResponse> {
  const qs = new URLSearchParams();
  if (params.source_id) qs.set("source_id", params.source_id);
  if (params.job_type) qs.set("job_type", params.job_type);
  if (params.status) qs.set("status", params.status);
  if (params.page) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return requestJson<BackgroundJobPageResponse>(`/jobs${suffix}`);
}

export async function clearFinishedJobs(
  sourceId?: string
): Promise<{ deleted_count: number }> {
  const qs = sourceId ? `?source_id=${encodeURIComponent(sourceId)}` : "";
  return requestJson<{ deleted_count: number }>(`/jobs${qs}`, {
    method: "DELETE",
  });
}

// --- Report Exporters ---

async function fetchReportBlob(path: string): Promise<Blob> {
  const apiKey = getStoredApiKey();
  const headers: Record<string, string> = {};
  if (apiKey) headers["X-API-Key"] = apiKey;

  const response = await fetch(`${API_BASE}${path}`, { headers });
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  return response.blob();
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadComplianceJson(sourceId?: string): Promise<void> {
  const qs = sourceId ? `?source_id=${encodeURIComponent(sourceId)}` : "";
  const blob = await fetchReportBlob(`/reports/compliance/json${qs}`);
  triggerFileDownload(blob, "compliance_audit_report.json");
}

export async function downloadComplianceCsv(
  section: "findings" | "audit",
  sourceId?: string
): Promise<void> {
  const qs = new URLSearchParams({ section });
  if (sourceId) qs.set("source_id", sourceId);
  const blob = await fetchReportBlob(`/reports/compliance/csv?${qs.toString()}`);
  triggerFileDownload(blob, `compliance_${section}_report.csv`);
}

export async function openPrintableHtmlReport(
  sourceId?: string
): Promise<void> {
  const qs = sourceId ? `?source_id=${encodeURIComponent(sourceId)}` : "";
  const blob = await fetchReportBlob(`/reports/compliance/html${qs}`);
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener,noreferrer");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}