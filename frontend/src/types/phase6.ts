export type ProbeStatus =
  | "reachable"
  | "unreachable"
  | "timeout"
  | "permission_denied"
  | "invalid_path";

export type WebhookEventType =
  | "scan_completed"
  | "pii_high_risk"
  | "recovery_completed"
  | "network_probe_failed"
  | "test_ping";

export interface NetworkProbeRequest {
  location: string;
  timeout_seconds?: number;
  max_retries?: number;
  sample_limit?: number;
}

export interface NetworkProbeResponse {
  raw_location: string;
  normalized_location: string;
  is_unc_path: boolean;
  reachable: boolean;
  readable: boolean;
  status: ProbeStatus;
  latency_ms: number;
  attempts: number;
  sample_entries: string[];
  error_message: string | null;
  checked_at: string;
}

export interface NetworkSourceCreateRequest {
  name: string;
  location: string;
  probe_timeout_seconds?: number;
  verify_connectivity?: boolean;
  ignore_patterns?: string[] | null;
  max_depth?: number | null;
  max_file_size_bytes?: number | null;
  config?: Record<string, unknown>;
}

export interface NetworkSourceResponse {
  id: string;
  name: string;
  source_type: string;
  normalized_location: string;
  status: string;
  probe_timeout_seconds: number;
  last_probe_status: string | null;
  last_probe_latency_ms: number | null;
  last_probed_at: string | null;
  last_probe_error: string | null;
  probe: NetworkProbeResponse | null;
}

export interface WebhookEndpointCreate {
  name: string;
  target_url: string;
  events: WebhookEventType[];
  secret_header?: string | null;
  secret_token?: string | null;
  timeout_seconds?: number;
  is_active?: boolean;
}

export interface WebhookEndpointUpdate {
  target_url?: string;
  events?: WebhookEventType[];
  secret_header?: string | null;
  secret_token?: string | null;
  timeout_seconds?: number;
  is_active?: boolean;
}

export interface WebhookEndpointResponse {
  id: string;
  name: string;
  target_url: string;
  events: string[];
  secret_header: string | null;
  has_secret_token: boolean;
  timeout_seconds: number;
  is_active: boolean;
  last_status_code: number | null;
  last_error: string | null;
  last_triggered_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WebhookDispatchResult {
  endpoint_id: string;
  endpoint_name: string;
  event_type: string;
  delivered: boolean;
  status_code: number | null;
  latency_ms: number;
  error_message: string | null;
}

export interface SystemReadinessResponse {
  status: "ready" | "degraded";
  app_version: string;
  database_ok: boolean;
  alembic_revision: string | null;
  rbac_enabled: boolean;
  total_sources: number;
  network_sources: number;
  active_webhooks: number;
  active_policy_rules: number;
  openapi_url: string;
  checked_at: string;
}