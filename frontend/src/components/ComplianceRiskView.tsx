import React, { useCallback, useEffect, useState } from "react";
import { fetchSourcesLite } from "../api/phase3Client";
import {
  createPolicyRule,
  deletePolicyRule,
  fetchPolicyRules,
  fetchRiskDashboard,
  fetchSensitiveFindings,
  queueAssetQuarantine,
  runComplianceScan,
  updateFindingStatus,
  updatePolicyRule,
} from "../api/phase4_5Client";
import type { SourceLite } from "../types/phase3";
import type {
  ExecutiveRiskDashboardResponse,
  FindingStatus,
  PiiScanResponse,
  PolicyRuleResponse,
  RuleType,
  SensitiveFindingResponse,
  SeverityLevel,
} from "../types/phase4_5";

interface ComplianceRiskViewProps {
  sources?: SourceLite[];
  initialSourceId?: string;
  onQuarantineQueued?: () => void;
}

type SubTab = "overview" | "findings" | "rules";

function tierBadgeClass(tier: string): string {
  switch (tier) {
    case "critical":
      return "bg-rose-100 text-rose-800 border-rose-200";
    case "high":
      return "bg-orange-100 text-orange-800 border-orange-200";
    case "medium":
      return "bg-amber-100 text-amber-800 border-amber-200";
    case "low":
      return "bg-sky-100 text-sky-800 border-sky-200";
    default:
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
  }
}

export const ComplianceRiskView: React.FC<ComplianceRiskViewProps> = ({
  sources: propSources,
  initialSourceId = "",
  onQuarantineQueued,
}) => {
  const [subTab, setSubTab] = useState<SubTab>("overview");
  const [sources, setSources] = useState<SourceLite[]>(propSources ?? []);
  const [selectedSourceId, setSelectedSourceId] =
    useState<string>(initialSourceId);

  const [dashboard, setDashboard] =
    useState<ExecutiveRiskDashboardResponse | null>(null);
  const [findings, setFindings] = useState<SensitiveFindingResponse[]>([]);
  const [findingsTotal, setFindingsTotal] = useState<number>(0);
  const [severityFilter, setSeverityFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("open");
  const [quarantineRoot, setQuarantineRoot] = useState<string>("./quarantine");

  const [rules, setRules] = useState<PolicyRuleResponse[]>([]);
  const [ruleName, setRuleName] = useState("");
  const [ruleType, setRuleType] = useState<RuleType>("keyword");
  const [rulePattern, setRulePattern] = useState("");
  const [ruleFindingType, setRuleFindingType] = useState("custom_policy");
  const [ruleSeverity, setRuleSeverity] = useState<SeverityLevel>("high");
  const [ruleAutoTriage, setRuleAutoTriage] = useState("flagged");
  const [ruleDescription, setRuleDescription] = useState("");

  const [scanning, setScanning] = useState(false);
  const [lastScan, setLastScan] = useState<PiiScanResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedSourceId(initialSourceId);
  }, [initialSourceId]);

  useEffect(() => {
    if (propSources !== undefined) {
      setSources(propSources);
      return;
    }
    fetchSourcesLite()
      .then((list) => setSources(list))
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Failed to load sources.");
      });
  }, [propSources]);

  const loadComplianceData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashRes, findingsRes, rulesRes] = await Promise.all([
        fetchRiskDashboard(selectedSourceId || undefined),
        fetchSensitiveFindings({
          source_id: selectedSourceId || undefined,
          severity: severityFilter || undefined,
          status: statusFilter || undefined,
          page: 1,
          page_size: 100,
        }),
        fetchPolicyRules(),
      ]);
      setDashboard(dashRes);
      setFindings(findingsRes.items);
      setFindingsTotal(findingsRes.total);
      setRules(rulesRes);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load compliance dashboard."
      );
    } finally {
      setLoading(false);
    }
  }, [selectedSourceId, severityFilter, statusFilter]);

  useEffect(() => {
    void loadComplianceData();
  }, [loadComplianceData]);

  const handleRunPiiScan = async () => {
    if (!selectedSourceId) {
      setError("Select a specific data source first to run PII & Secrets scan.");
      return;
    }
    setScanning(true);
    setError(null);
    setNotice(null);
    try {
      const res = await runComplianceScan(selectedSourceId, {
        auto_extract_missing: true,
        auto_flag_high_risk: true,
      });
      setLastScan(res);
      setNotice(
        `Scan complete: ${res.assets_scanned} assets scanned, ${res.findings_created} findings created, ${res.assets_flagged} assets flagged.`
      );
      await loadComplianceData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Compliance scan failed.");
    } finally {
      setScanning(false);
    }
  };

  const handleFindingStatusChange = async (
    findingId: string,
    nextStatus: FindingStatus
  ) => {
    setError(null);
    try {
      await updateFindingStatus(findingId, nextStatus);
      await loadComplianceData();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to update finding status."
      );
    }
  };

  const handleQueueQuarantine = async (assetId: string, assetName: string) => {
    const trimmedRoot = quarantineRoot.trim();
    if (!trimmedRoot) {
      setError("Enter a Quarantine Root directory path first.");
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await queueAssetQuarantine(assetId, {
        quarantine_root: trimmedRoot,
        notes: `Queued from Compliance Scanner (${assetName})`,
      });
      setNotice(
        `Queued "${assetName}" for quarantine -> ${res.target_path}. Open Execute & Audit to run.`
      );
      onQuarantineQueued?.();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to queue quarantine."
      );
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim() || !rulePattern.trim()) {
      setError("Rule name and pattern are required.");
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await createPolicyRule({
        name: ruleName.trim(),
        rule_type: ruleType,
        pattern: rulePattern.trim(),
        finding_type: ruleFindingType.trim() || "custom_policy",
        severity: ruleSeverity,
        auto_triage_status: ruleAutoTriage || null,
        is_active: true,
        description: ruleDescription.trim() || null,
      });
      setRuleName("");
      setRulePattern("");
      setRuleDescription("");
      setNotice("Custom policy rule created.");
      await loadComplianceData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to create rule.");
    }
  };

  const handleToggleRule = async (rule: PolicyRuleResponse) => {
    try {
      await updatePolicyRule(rule.id, { is_active: !rule.is_active });
      await loadComplianceData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to toggle rule.");
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    try {
      await deletePolicyRule(ruleId);
      setNotice("Policy rule deleted.");
      await loadComplianceData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to delete rule.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              PII / Secrets Compliance &amp; Executive Risk Dashboard
            </h2>
            <p className="text-sm text-slate-500">
              Detect Aadhaar, PAN, Credit Cards (Luhn), Emails, Phones, API
              Keys, and custom policy rules with masked snippets &amp; 0-100 risk
              scoring.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedSourceId}
              onChange={(e) => setSelectedSourceId(e.target.value)}
              disabled={sources.length === 0}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-800 disabled:opacity-50"
            >
              <option value="">All Sources ({sources.length})</option>
              {sources.map((src) => (
                <option key={src.id} value={src.id}>
                  {src.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleRunPiiScan}
              disabled={scanning || !selectedSourceId || sources.length === 0}
              className="rounded-md bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {scanning ? "Scanning PII..." : "Run PII & Secrets Scan"}
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          {(
            [
              ["overview", "Executive Risk Overview"],
              ["findings", `Sensitive Findings (${findingsTotal})`],
              ["rules", `Policy Rules (${rules.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                subTab === key
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {lastScan && (
          <div className="mt-4 flex flex-wrap gap-4 rounded-md border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs text-indigo-900">
            <span>
              <strong>Scanned:</strong> {lastScan.assets_scanned}
            </span>
            <span>
              <strong>Critical:</strong> {lastScan.critical_count}
            </span>
            <span>
              <strong>High:</strong> {lastScan.high_count}
            </span>
            <span>
              <strong>Medium:</strong> {lastScan.medium_count}
            </span>
            <span>
              <strong>Low:</strong> {lastScan.low_count}
            </span>
            <span>
              <strong>Auto-Flagged:</strong> {lastScan.assets_flagged}
            </span>
          </div>
        )}

        {notice && (
          <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
            {notice}
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-md border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700">
            {error}
          </div>
        )}
      </div>

      {dashboard && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold uppercase text-slate-500">
              Overall Risk Score
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-bold text-slate-900">
                {dashboard.overall_risk_score}
              </span>
              <span className="text-xs text-slate-500">/ 100</span>
              <span
                className={`ml-auto rounded border px-2 py-0.5 text-xs font-semibold uppercase ${tierBadgeClass(
                  dashboard.overall_risk_tier
                )}`}
              >
                {dashboard.overall_risk_tier}
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold uppercase text-slate-500">
              Open Findings
            </div>
            <div className="mt-2 text-3xl font-bold text-slate-900">
              {dashboard.total_open_findings}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Across {dashboard.total_sources} source(s)
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold uppercase text-slate-500">
              Critical / High Severity
            </div>
            <div className="mt-2 text-3xl font-bold text-rose-700">
              {dashboard.severity_counts.critical ?? 0}{" "}
              <span className="text-lg text-slate-400">/</span>{" "}
              <span className="text-orange-600">
                {dashboard.severity_counts.high ?? 0}
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Medium: {dashboard.severity_counts.medium ?? 0} &middot; Low:{" "}
              {dashboard.severity_counts.low ?? 0}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold uppercase text-slate-500">
              Extraction Coverage
            </div>
            <div className="mt-2 text-3xl font-bold text-slate-900">
              {dashboard.extracted_assets}{" "}
              <span className="text-base font-normal text-slate-500">
                / {dashboard.total_assets}
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Files indexed for compliance inspection
            </div>
          </div>
        </div>
      )}

      {subTab === "overview" && dashboard && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">
              Source Risk Breakdown
            </h3>
            {dashboard.sources.length === 0 ? (
              <p className="text-sm text-slate-500">No sources registered.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Source</th>
                      <th className="px-3 py-2">Assets</th>
                      <th className="px-3 py-2">Open Findings</th>
                      <th className="px-3 py-2">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dashboard.sources.map((src) => (
                      <tr key={src.source_id}>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {src.source_name}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {src.extracted_assets}/{src.total_assets}
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          {src.open_findings} ({src.critical_findings} crit)
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`rounded border px-2 py-0.5 font-semibold ${tierBadgeClass(
                              src.risk_tier
                            )}`}
                          >
                            {src.risk_score} ({src.risk_tier})
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">
              Top Risky Assets
            </h3>
            {dashboard.top_risky_assets.length === 0 ? (
              <p className="text-sm text-slate-500">
                No risky assets detected yet. Run a PII &amp; Secrets scan above.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Asset</th>
                      <th className="px-3 py-2">Findings</th>
                      <th className="px-3 py-2">Risk</th>
                      <th className="px-3 py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dashboard.top_risky_assets.map((asset) => (
                      <tr key={asset.asset_id}>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-900">
                            {asset.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {asset.source_name} &middot; {asset.relative_path}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          {asset.open_findings} ({asset.critical_findings} crit)
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`rounded border px-2 py-0.5 font-semibold ${tierBadgeClass(
                              asset.risk_tier
                            )}`}
                          >
                            {asset.risk_score}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() =>
                              void handleQueueQuarantine(
                                asset.asset_id,
                                asset.name
                              )
                            }
                            className="rounded border border-rose-300 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
                          >
                            Quarantine
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === "findings" && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="">All Severities</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="">All Statuses</option>
                <option value="open">Open</option>
                <option value="acknowledged">Acknowledged</option>
                <option value="false_positive">False Positive</option>
                <option value="remediated">Remediated</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label className="text-xs text-slate-500">Quarantine Root:</label>
              <input
                type="text"
                value={quarantineRoot}
                onChange={(e) => setQuarantineRoot(e.target.value)}
                placeholder="e.g. ./quarantine or C:\quarantine"
                className="w-72 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-mono text-slate-800"
              />
            </div>
          </div>

          {loading ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Loading findings...
            </p>
          ) : findings.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No sensitive findings match the current filter.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Asset</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Severity</th>
                    <th className="px-3 py-2">Matches</th>
                    <th className="px-3 py-2">Masked Evidence</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {findings.map((f) => (
                    <tr key={f.id}>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900">
                          {f.asset_name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {f.source_name} &middot; {f.relative_path}
                        </div>
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-700">
                        {f.finding_type}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded border px-2 py-0.5 font-semibold uppercase ${tierBadgeClass(
                            f.severity
                          )}`}
                        >
                          {f.severity}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-slate-700">
                        {f.match_count}
                      </td>
                      <td className="max-w-sm px-3 py-2">
                        <code className="block truncate rounded bg-slate-100 px-2 py-1 text-[11px] text-slate-800">
                          {f.masked_snippet}
                        </code>
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={f.status}
                          onChange={(e) =>
                            void handleFindingStatusChange(
                              f.id,
                              e.target.value as FindingStatus
                            )
                          }
                          className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-800"
                        >
                          <option value="open">open</option>
                          <option value="acknowledged">acknowledged</option>
                          <option value="false_positive">false_positive</option>
                          <option value="remediated">remediated</option>
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() =>
                            void handleQueueQuarantine(f.asset_id, f.asset_name)
                          }
                          className="rounded border border-rose-300 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
                        >
                          Queue Quarantine
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === "rules" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateRule}
            className="space-y-3 rounded-lg border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5"
          >
            <h3 className="text-sm font-semibold text-slate-900">
              Create Custom Policy Rule
            </h3>
            <input
              type="text"
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              placeholder="Rule Name (e.g. Project Omega Guard)"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={ruleType}
                onChange={(e) => setRuleType(e.target.value as RuleType)}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="keyword">Keyword</option>
                <option value="regex">Regex</option>
              </select>
              <select
                value={ruleSeverity}
                onChange={(e) =>
                  setRuleSeverity(e.target.value as SeverityLevel)
                }
                className="rounded-md border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
            <input
              type="text"
              value={rulePattern}
              onChange={(e) => setRulePattern(e.target.value)}
              placeholder="Pattern (keyword or regex)"
              className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={ruleFindingType}
                onChange={(e) => setRuleFindingType(e.target.value)}
                placeholder="Finding Type Tag"
                className="rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={ruleAutoTriage}
                onChange={(e) => setRuleAutoTriage(e.target.value)}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">No Auto-Triage</option>
                <option value="flagged">Auto-Flag</option>
                <option value="corrupted">Mark Corrupted</option>
              </select>
            </div>
            <input
              type="text"
              value={ruleDescription}
              onChange={(e) => setRuleDescription(e.target.value)}
              placeholder="Description (optional)"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="w-full rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Add Policy Rule
            </button>
          </form>

          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">
              Configured Policy Rules ({rules.length})
            </h3>
            {rules.length === 0 ? (
              <p className="text-sm text-slate-500">
                No custom policy rules yet. Built-in Aadhaar, PAN, Card, Email,
                Phone, and API Secret detectors always run automatically.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {rules.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-start justify-between gap-3 py-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">
                          {r.name}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${tierBadgeClass(
                            r.severity
                          )}`}
                        >
                          {r.severity}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                          {r.rule_type}
                        </span>
                      </div>
                      <div className="font-mono text-slate-700">
                        {r.pattern}
                      </div>
                      {r.description && (
                        <div className="text-slate-500">{r.description}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleRule(r)}
                        className={`rounded px-2 py-1 font-medium ${
                          r.is_active
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {r.is_active ? "Active" : "Paused"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteRule(r.id)}
                        className="rounded border border-rose-200 px-2 py-1 text-rose-700 hover:bg-rose-50"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ComplianceRiskView;