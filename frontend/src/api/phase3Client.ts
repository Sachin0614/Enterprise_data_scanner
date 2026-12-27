import type {
  AssetExtractionResponse,
  ContentSearchPageResponse,
  ExtractionRunRequest,
  ExtractionRunResponse,
  RecoveryAuditPageResponse,
  RecoveryExecuteRequest,
  RecoveryExecuteResponse,
  SourceLite,
} from "../types/phase3";

function getApiBase(): string {
  const envUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (envUrl) {
    const clean = envUrl.replace(/\/+$/, "");
    return clean.endsWith("/api/v1") ? clean : `${clean}/api/v1`;
  }
  if (typeof window !== "undefined" && window.location.port === "5173") {
    return "http://127.0.0.1:8000/api/v1";
  }
  return "/api/v1";
}

const API_BASE = getApiBase();

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const errBody = (await response.json()) as { detail?: string };
      if (errBody?.detail) detail = errBody.detail;
    } catch {
      // keep status fallback
    }
    throw new Error(detail);
  }

  return (await response.json()) as T;
}

export async function fetchSourcesLite(): Promise<SourceLite[]> {
  const data = await requestJson<SourceLite[] | { items?: SourceLite[] }>("/sources");
  if (Array.isArray(data)) return data;
  return Array.isArray(data?.items) ? data.items : [];
}

export async function runSourceExtraction(
  sourceId: string,
  payload: ExtractionRunRequest = {}
): Promise<ExtractionRunResponse> {
  return requestJson<ExtractionRunResponse>(
    `/sources/${encodeURIComponent(sourceId)}/extract`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function extractSingleAsset(
  assetId: string
): Promise<AssetExtractionResponse> {
  return requestJson<AssetExtractionResponse>(
    `/assets/${encodeURIComponent(assetId)}/extract`,
    { method: "POST" }
  );
}

export async function getAssetExtraction(
  assetId: string
): Promise<AssetExtractionResponse | null> {
  return requestJson<AssetExtractionResponse | null>(
    `/assets/${encodeURIComponent(assetId)}/extraction`
  );
}

export async function searchExtractedContent(params: {
  q: string;
  source_id?: string;
  category?: string;
  page?: number;
  page_size?: number;
}): Promise<ContentSearchPageResponse> {
  const qs = new URLSearchParams();
  qs.set("q", params.q);
  if (params.source_id) qs.set("source_id", params.source_id);
  if (params.category) qs.set("category", params.category);
  if (params.page) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));
  return requestJson<ContentSearchPageResponse>(`/search/content?${qs.toString()}`);
}

export async function executeRecovery(
  payload: RecoveryExecuteRequest
): Promise<RecoveryExecuteResponse> {
  return requestJson<RecoveryExecuteResponse>("/recovery/execute", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchRecoveryAuditLogs(params: {
  source_id?: string;
  dry_run?: boolean | null;
  page?: number;
  page_size?: number;
} = {}): Promise<RecoveryAuditPageResponse> {
  const qs = new URLSearchParams();
  if (params.source_id) qs.set("source_id", params.source_id);
  if (params.dry_run !== undefined && params.dry_run !== null) {
    qs.set("dry_run", String(params.dry_run));
  }
  if (params.page) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return requestJson<RecoveryAuditPageResponse>(`/recovery/audit/logs${suffix}`);
}