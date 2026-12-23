export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface HealthResponse {
  status: string;
  app_name: string;
  version: string;
  database_status: string;
  supported_source_types: string[];
}

export interface SourceValidationResponse {
  is_valid: boolean;
  normalized_location: string;
  message: string;
}

export interface SourceCreateRequest {
  name: string;
  source_type: "local_folder";
  root_path: string;
  ignore_patterns?: string[];
  max_depth?: number | null;
  max_file_size_bytes?: number | null;
}

export interface SourceRulesUpdateRequest {
  ignore_patterns: string[];
  max_depth: number | null;
  max_file_size_bytes: number | null;
}

export interface SourceResponse {
  id: string;
  name: string;
  source_type: string;
  normalized_location: string;
  config_json: Record<string, unknown>;
  ignore_patterns_json: string[];
  max_depth: number | null;
  max_file_size_bytes: number | null;
  status: string;
  asset_count: number;
  last_scanned_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ScanRunResponse {
  id: string;
  source_id: string;
  source_name: string;
  scan_type: string;
  status: string;
  total_discovered: number;
  supported_count: number;
  unsupported_count: number;
  error_count: number;
  started_at: string;
  finished_at: string | null;
}

export interface ScanErrorResponse {
  id: string;
  scan_run_id: string;
  source_id: string;
  target_path: string;
  error_stage: string;
  error_code: string;
  error_message: string;
  occurred_at: string;
}

export type TriageStatus = "healthy" | "flagged" | "quarantined" | "corrupted";

export interface AssetSummaryResponse {
  id: string;
  source_id: string;
  source_name: string;
  source_type: string;
  asset_type: string;
  name: string;
  canonical_path: string;
  relative_path: string;
  extension: string;
  mime_type: string;
  category: string;
  is_supported: boolean;
  size_bytes: number;
  content_sha256: string | null;
  triage_status: TriageStatus | string;
  triage_reason: string | null;
  discovery_status: string;
  source_modified_at: string | null;
  discovered_at: string;
  updated_at: string;
}

export interface AssetDetailResponse extends AssetSummaryResponse {
  last_scan_run_id: string | null;
  source_created_at: string | null;
  fingerprint: string;
  metadata_json: Record<string, unknown>;
}

export interface AssetInventorySummary {
  total_assets: number;
  supported_assets: number;
  unsupported_assets: number;
  missing_assets: number;
  total_errors: number;
  flagged_assets: number;
  duplicate_groups: number;
}

export interface AssetTriageUpdateRequest {
  triage_status: TriageStatus;
  triage_reason?: string | null;
}

export interface DuplicateGroupResponse {
  content_sha256: string;
  file_count: number;
  total_size_bytes: number;
  wasted_bytes: number;
  sample_name: string;
  assets: AssetSummaryResponse[];
}

export type RecoveryActionType = "copy" | "quarantine" | "restore" | "verify";
export type RecoveryItemStatus =
  | "planned"
  | "approved"
  | "completed"
  | "skipped"
  | "failed";

export interface RecoveryManifestCreateRequest {
  source_id: string;
  asset_id: string;
  action_type: RecoveryActionType;
  target_path: string;
  notes?: string | null;
}

export interface RecoveryManifestUpdateRequest {
  status: RecoveryItemStatus;
  target_path?: string | null;
  notes?: string | null;
}

export interface RecoveryManifestItemResponse {
  id: string;
  source_id: string;
  asset_id: string;
  asset_name: string;
  canonical_path: string;
  size_bytes: number;
  content_sha256: string | null;
  action_type: RecoveryActionType | string;
  target_path: string;
  status: RecoveryItemStatus | string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}