import type {
  AssetDetailResponse,
  AssetInventorySummary,
  AssetQueryParams,
  AssetSummaryResponse,
  HealthResponse,
  PaginatedResponse,
  ScanErrorResponse,
  ScanRunResponse,
  SourceCreateRequest,
  SourceResponse,
  SourceValidateRequest,
  SourceValidationResponse,
} from "../types/api";

const API_BASE = "/api/v1";

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers);
  if (options?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") ?? "";
  const isJson = contentType.includes("application/json");
  const body: unknown = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    let code: string | undefined;

    if (typeof body === "object" && body !== null) {
      const record = body as Record<string, unknown>;
      if (typeof record.error === "object" && record.error !== null) {
        const errObj = record.error as Record<string, unknown>;
        if (typeof errObj.message === "string") message = errObj.message;
        if (typeof errObj.code === "string") code = errObj.code;
      } else if (typeof record.detail === "string") {
        message = record.detail;
      } else if (typeof record.message === "string") {
        message = record.message;
      }
    } else if (typeof body === "string" && body.trim()) {
      message = body;
    }

    throw new ApiError(message, response.status, code);
  }

  return body as T;
}

function toQueryString(
  params: Record<string, string | number | boolean | undefined>
): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      qs.set(key, String(value));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : "";
}

export const apiClient = {
  getHealth(): Promise<HealthResponse> {
    return request<HealthResponse>("/health");
  },

  validateSource(
    payload: SourceValidateRequest
  ): Promise<SourceValidationResponse> {
    return request<SourceValidationResponse>("/sources/validate", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  createSource(payload: SourceCreateRequest): Promise<SourceResponse> {
    return request<SourceResponse>("/sources", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  listSources(sourceType?: string): Promise<SourceResponse[]> {
    const qs = toQueryString({ source_type: sourceType });
    return request<SourceResponse[]>(`/sources${qs}`);
  },

  deleteSource(sourceId: string): Promise<void> {
    return request<void>(`/sources/${encodeURIComponent(sourceId)}`, {
      method: "DELETE",
    });
  },

  triggerScan(sourceId: string): Promise<ScanRunResponse> {
    return request<ScanRunResponse>(
      `/sources/${encodeURIComponent(sourceId)}/scan`,
      {
        method: "POST",
      }
    );
  },

  listScans(
    sourceId?: string,
    limit = 25,
    offset = 0
  ): Promise<ScanRunResponse[]> {
    const qs = toQueryString({ source_id: sourceId, limit, offset });
    return request<ScanRunResponse[]>(`/scans${qs}`);
  },

  listRecentErrors(
    sourceId?: string,
    page = 1,
    pageSize = 25
  ): Promise<PaginatedResponse<ScanErrorResponse>> {
    const qs = toQueryString({
      source_id: sourceId,
      page,
      page_size: pageSize,
    });
    return request<PaginatedResponse<ScanErrorResponse>>(
      `/scans/errors/recent${qs}`
    );
  },

  getScanErrors(
    scanId: string,
    page = 1,
    pageSize = 50
  ): Promise<PaginatedResponse<ScanErrorResponse>> {
    const qs = toQueryString({ page, page_size: pageSize });
    return request<PaginatedResponse<ScanErrorResponse>>(
      `/scans/${encodeURIComponent(scanId)}/errors${qs}`
    );
  },

  getInventorySummary(sourceId?: string): Promise<AssetInventorySummary> {
    const qs = toQueryString({ source_id: sourceId });
    return request<AssetInventorySummary>(`/assets/summary${qs}`);
  },

  listAssets(
    params: AssetQueryParams = {}
  ): Promise<PaginatedResponse<AssetSummaryResponse>> {
    const qs = toQueryString({
      search: params.search?.trim() || undefined,
      source_id: params.source_id || undefined,
      category: params.category || undefined,
      is_supported: params.is_supported === "" ? undefined : params.is_supported,
      discovery_status: params.discovery_status || undefined,
      page: params.page ?? 1,
      page_size: params.page_size ?? 25,
    });
    return request<PaginatedResponse<AssetSummaryResponse>>(`/assets${qs}`);
  },

  getAssetDetail(assetId: string): Promise<AssetDetailResponse> {
    return request<AssetDetailResponse>(
      `/assets/${encodeURIComponent(assetId)}`
    );
  },
};