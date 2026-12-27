import { getBackendOrigin, getStoredApiKey } from "./phase4_5Client";
import type {
  NetworkProbeRequest,
  NetworkProbeResponse,
  NetworkSourceCreateRequest,
  NetworkSourceResponse,
  SystemReadinessResponse,
  WebhookDispatchResult,
  WebhookEndpointCreate,
  WebhookEndpointResponse,
  WebhookEndpointUpdate,
} from "../types/phase6";

function getApiBase(): string {
  const origin = getBackendOrigin();
  return origin ? `${origin}/api/v1` : "/api/v1";
}

const API_BASE = getApiBase();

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

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: buildHeaders(init?.headers),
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

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export async function probeNetworkShare(
  payload: NetworkProbeRequest
): Promise<NetworkProbeResponse> {
  return requestJson<NetworkProbeResponse>("/sources/network/probe", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchSourceConnectivity(): Promise<
  NetworkSourceResponse[]
> {
  return requestJson<NetworkSourceResponse[]>("/sources/connectivity");
}

export async function registerNetworkSource(
  payload: NetworkSourceCreateRequest
): Promise<NetworkSourceResponse> {
  return requestJson<NetworkSourceResponse>("/sources/network", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function probeRegisteredSource(
  sourceId: string,
  timeoutSeconds?: number
): Promise<NetworkSourceResponse> {
  const qs = timeoutSeconds ? `?timeout_seconds=${timeoutSeconds}` : "";
  return requestJson<NetworkSourceResponse>(
    `/sources/${encodeURIComponent(sourceId)}/probe${qs}`,
    { method: "POST" }
  );
}

export async function fetchWebhookEndpoints(): Promise<
  WebhookEndpointResponse[]
> {
  return requestJson<WebhookEndpointResponse[]>("/integrations/webhooks");
}

export async function createWebhookEndpoint(
  payload: WebhookEndpointCreate
): Promise<WebhookEndpointResponse> {
  return requestJson<WebhookEndpointResponse>("/integrations/webhooks", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateWebhookEndpoint(
  webhookId: string,
  payload: WebhookEndpointUpdate
): Promise<WebhookEndpointResponse> {
  return requestJson<WebhookEndpointResponse>(
    `/integrations/webhooks/${encodeURIComponent(webhookId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteWebhookEndpoint(webhookId: string): Promise<void> {
  await requestJson<void>(
    `/integrations/webhooks/${encodeURIComponent(webhookId)}`,
    { method: "DELETE" }
  );
}

export async function testWebhookEndpoint(
  webhookId: string
): Promise<WebhookDispatchResult> {
  return requestJson<WebhookDispatchResult>(
    `/integrations/webhooks/${encodeURIComponent(webhookId)}/test`,
    { method: "POST" }
  );
}

export async function fetchSystemReadiness(): Promise<SystemReadinessResponse> {
  return requestJson<SystemReadinessResponse>("/system/readiness");
}