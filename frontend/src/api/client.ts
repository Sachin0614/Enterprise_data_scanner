import type {
  AssetDetailResponse,
  AssetInventorySummary,
  AssetSummaryResponse,
  AssetTriageUpdateRequest,
  DuplicateGroupResponse,
  HealthResponse,
  PaginatedResponse,
  RecoveryManifestCreateRequest,
  RecoveryManifestItemResponse,
  RecoveryManifestUpdateRequest,
  ScanErrorResponse,
  ScanRunResponse,
  SourceCreateRequest,
  SourceResponse,
  SourceRulesUpdateRequest,
  SourceValidationResponse,
} from "../types/api";

function getApiBase(): string {
  const envUrl = (
    import.meta.env.VITE_API_BASE_URL as string | undefined
  )?.trim();
  if (envUrl) {
    const clean = envUrl.replace(/\/+$/, "");
    return clean.endsWith("/api/v1") ? clean : `${clean}/api/v1`;
  }
  if (typeof window !== "undefined" && window.location.port === "5173") {
    return "http://127.0.0.1:8000/api/v1";
  }
  return "/api/v1";
}

export const API_BASE_URL = getApiBase();

function buildQuery(
  params: Record<string, string | number | boolean | undefined | null>
): string {
  const qs = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== null && val !== "") {
      qs.set(key, String(val));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : "";
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (typeof window !== "undefined" && !headers.has("X-API-Key")) {
    const apiKey = window.localStorage.getItem("eds_api_key")?.trim();
    if (apiKey) {
      headers.set("X-API-Key", apiKey);
    }
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.detail === "string") {
        message = data.detail;
      } else if (typeof data?.message === "string") {
        message = data.message;
      } else if (typeof data?.error?.message === "string") {
        message = data.error.message;
      }
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const apiClient = {
  getHealth: () => request<HealthResponse>("/health"),

  // Sources
  validateSource: (root_path: string) =>
    request<SourceValidationResponse>("/sources/validate", {
      method: "POST",
      body: JSON.stringify({ source_type: "local_folder", root_path }),
    }),

  listSources: () => request<SourceResponse[]>("/sources"),

  createSource: (payload: SourceCreateRequest) =>
    request<SourceResponse>("/sources", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateSourceRules: (sourceId: string, payload: SourceRulesUpdateRequest) =>
    request<SourceResponse>(`/sources/${sourceId}/rules`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  deleteSource: (sourceId: string) =>
    request<void>(`/sources/${sourceId}`, { method: "DELETE" }),

  triggerScan: (sourceId: string) =>
    request<ScanRunResponse>(`/sources/${sourceId}/scan`, { method: "POST" }),

  // Scans
  listScans: (sourceId?: string, limit = 25) =>
    request<ScanRunResponse[]>(
      `/scans${buildQuery({ source_id: sourceId, limit })}`
    ),

  listRecentErrors: (sourceId?: string, page = 1, pageSize = 25) =>
    request<PaginatedResponse<ScanErrorResponse>>(
      `/scans/errors/recent${buildQuery({
        source_id: sourceId,
        page,
        page_size: pageSize,
      })}`
    ),

  // Assets & Triage
  getSummary: (sourceId?: string) =>
    request<AssetInventorySummary>(
      `/assets/summary${buildQuery({ source_id: sourceId })}`
    ),

  listAssets: (params: {
    search?: string;
    source_id?: string;
    category?: string;
    is_supported?: boolean;
    discovery_status?: string;
    triage_status?: string;
    content_sha256?: string;
    page?: number;
    page_size?: number;
  }) =>
    request<PaginatedResponse<AssetSummaryResponse>>(
      `/assets${buildQuery(params)}`
    ),

  getAssetDetail: (assetId: string) =>
    request<AssetDetailResponse>(`/assets/${assetId}`),

  updateAssetTriage: (assetId: string, payload: AssetTriageUpdateRequest) =>
    request<AssetDetailResponse>(`/assets/${assetId}/triage`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  listDuplicateGroups: (sourceId?: string, page = 1, pageSize = 20) =>
    request<PaginatedResponse<DuplicateGroupResponse>>(
      `/assets/duplicates${buildQuery({
        source_id: sourceId,
        page,
        page_size: pageSize,
      })}`
    ),

  // Recovery Manifest
  listRecoveryItems: (params: {
    source_id?: string;
    status?: string;
    page?: number;
    page_size?: number;
  }) =>
    request<PaginatedResponse<RecoveryManifestItemResponse>>(
      `/recovery${buildQuery(params)}`
    ),

  createRecoveryItem: (payload: RecoveryManifestCreateRequest) =>
    request<RecoveryManifestItemResponse>("/recovery", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateRecoveryItem: (
    itemId: string,
    payload: RecoveryManifestUpdateRequest
  ) =>
    request<RecoveryManifestItemResponse>(`/recovery/${itemId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteRecoveryItem: (itemId: string) =>
    request<void>(`/recovery/${itemId}`, { method: "DELETE" }),

  getRecoveryExportUrl: (
    format: "csv" | "json",
    params?: { source_id?: string; status?: string }
  ) =>
    `${API_BASE_URL}/recovery/export/${format}${buildQuery({
      source_id: params?.source_id,
      status: params?.status,
    })}`,
};