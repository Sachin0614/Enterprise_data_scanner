export type SeverityLevel = "low" | "medium" | "high" | "critical";
export type FindingStatus =
  | "open"
  | "acknowledged"
  | "false_positive"
  | "remediated";
export type RuleType = "keyword" | "regex";
export type JobType = "scan" | "extract" | "pii_scan" | "recovery_execute";

export interface PolicyRuleCreate {
  name: string;
  rule_type: RuleType;
  pattern: string;
  finding_type: string;
  severity: SeverityLevel;
  auto_triage_status?: string | null;
  is_active?: boolean;
  description?: string | null;
}

export interface PolicyRuleUpdate {
  pattern?: string;
  finding_type?: string;
  severity?: SeverityLevel;
  auto_triage_status?: string | null;
  is_active?: boolean;
  description?: string | null;
}

export interface PolicyRuleResponse {
  id: string;
  name: string;
  rule_type: RuleType;
  pattern: string;
  finding_type: string;
  severity: SeverityLevel;
  auto_triage_status: string | null;
  is_active: boolean;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface PiiScanRequest {
  auto_extract_missing?: boolean;
  auto_flag_high_risk?: boolean;
  max_files?: number | null;
}

export interface PiiScanResponse {
  source_id: string;
  assets_scanned: number;
  findings_created: number;
  critical_count: number;
  high_count: number;
  medium_count: number;
  low_count: number;
  assets_flagged: number;
}

export interface SensitiveFindingResponse {
  id: string;
  asset_id: string;
  asset_name: string;
  relative_path: string;
  canonical_path: string;
  source_id: string;
  source_name: string;
  rule_id: string | null;
  finding_type: string;
  severity: SeverityLevel;
  detector_name: string;
  match_count: number;
  masked_snippet: string;
  status: FindingStatus;
  detected_at: string;
  updated_at: string;
}

export interface SensitiveFindingPageResponse {
  items: SensitiveFindingResponse[];
  total: number;
  page: number;
  page_size: number;
}

export interface QueueQuarantineRequest {
  quarantine_root: string;
  notes?: string | null;
}

export interface QueueQuarantineResponse {
  manifest_item_id: string;
  asset_id: string;
  target_path: string;
  status: string;
}

export interface AssetRiskSummary {
  asset_id: string;
  source_id: string;
  source_name: string;
  name: string;
  relative_path: string;
  triage_status: string;
  risk_score: number;
  risk_tier: string;
  open_findings: number;
  critical_findings: number;
  high_findings: number;
}

export interface SourceRiskSummary {
  source_id: string;
  source_name: string;
  total_assets: number;
  extracted_assets: number;
  open_findings: number;
  critical_findings: number;
  high_findings: number;
  risk_score: number;
  risk_tier: string;
}

export interface ExecutiveRiskDashboardResponse {
  overall_risk_score: number;
  overall_risk_tier: string;
  total_sources: number;
  total_assets: number;
  extracted_assets: number;
  total_open_findings: number;
  severity_counts: Record<string, number>;
  finding_type_counts: Record<string, number>;
  sources: SourceRiskSummary[];
  top_risky_assets: AssetRiskSummary[];
}

export interface BackgroundJobCreateRequest {
  job_type: JobType;
  source_id?: string | null;
  params?: Record<string, unknown>;
}

export interface BackgroundJobResponse {
  id: string;
  job_type: JobType;
  source_id: string | null;
  status: string;
  progress_pct: number;
  payload_json: Record<string, unknown>;
  result_json: Record<string, unknown> | null;
  error_message: string | null;
  created_by: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface BackgroundJobPageResponse {
  items: BackgroundJobResponse[];
  total: number;
  page: number;
  page_size: number;
}

export interface AuthStatusResponse {
  rbac_enabled: boolean;
  role: string;
  permissions: string[];
}