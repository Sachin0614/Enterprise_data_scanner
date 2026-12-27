export interface SourceLite {
  id: string;
  name: string;
  normalized_location?: string;
}

export interface ExtractionRunRequest {
  force_reextract?: boolean;
  max_files?: number | null;
}

export interface ExtractionRunResponse {
  source_id: string;
  processed_count: number;
  extracted_count: number;
  skipped_count: number;
  failed_count: number;
}

export interface TabularSheetSummary {
  sheet_name: string;
  row_count: number;
  row_count_truncated?: boolean;
  column_count: number;
  headers: string[];
}

export interface TabularSummary {
  format: string;
  sheet_count?: number;
  total_rows?: number;
  row_count?: number;
  row_count_truncated?: boolean;
  column_count?: number;
  headers?: string[];
  sheets?: TabularSheetSummary[];
}

export interface AssetExtractionResponse {
  id: string;
  asset_id: string;
  source_id: string;
  status: string;
  extractor_name: string;
  content_preview: string | null;
  char_count: number;
  word_count: number;
  page_count: number | null;
  tabular_summary_json: TabularSummary | null;
  error_message: string | null;
  extracted_fingerprint: string;
  extracted_at: string;
  updated_at: string;
}

export interface ContentSearchHit {
  asset_id: string;
  source_id: string;
  source_name: string;
  name: string;
  relative_path: string;
  canonical_path: string;
  category: string;
  extension: string;
  triage_status: string;
  snippet: string;
  rank: number;
  char_count: number;
  word_count: number;
  extracted_at: string | null;
}

export interface ContentSearchPageResponse {
  items: ContentSearchHit[];
  total: number;
  page: number;
  page_size: number;
}

export interface RecoveryExecuteRequest {
  source_id?: string | null;
  item_ids?: string[] | null;
  dry_run: boolean;
  overwrite: boolean;
  only_approved: boolean;
}

export interface RecoveryExecutionItemResult {
  manifest_item_id: string;
  asset_id: string;
  asset_name: string;
  action_type: string;
  source_path: string;
  target_path: string;
  dry_run: boolean;
  status: string;
  bytes_transferred: number;
  expected_sha256: string | null;
  actual_sha256: string | null;
  hash_verified: boolean | null;
  message: string | null;
  audit_log_id: string;
}

export interface RecoveryExecuteResponse {
  dry_run: boolean;
  total_selected: number;
  succeeded_count: number;
  failed_count: number;
  skipped_count: number;
  results: RecoveryExecutionItemResult[];
}

export interface RecoveryAuditLog {
  id: string;
  manifest_item_id: string | null;
  source_id: string;
  asset_id: string | null;
  action_type: string;
  dry_run: boolean;
  source_path: string;
  target_path: string;
  expected_sha256: string | null;
  actual_sha256: string | null;
  hash_verified: boolean | null;
  bytes_transferred: number;
  status: string;
  message: string | null;
  executed_at: string;
}

export interface RecoveryAuditPageResponse {
  items: RecoveryAuditLog[];
  total: number;
  page: number;
  page_size: number;
}