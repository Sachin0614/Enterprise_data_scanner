import React, { useCallback, useEffect, useRef, useState } from "react";
import { fetchSourcesLite } from "../api/phase3Client";
import {
  clearFinishedJobs,
  downloadComplianceCsv,
  downloadComplianceJson,
  enqueueBackgroundJob,
  fetchAuthStatus,
  fetchBackgroundJobs,
  getStoredApiKey,
  openPrintableHtmlReport,
  setStoredApiKey,
} from "../api/phase4_5Client";
import type { SourceLite } from "../types/phase3";
import type {
  AuthStatusResponse,
  BackgroundJobResponse,
  JobType,
} from "../types/phase4_5";

interface JobsAndReportsViewProps {
  sources?: SourceLite[];
  initialSourceId?: string;
  onJobCompleted?: () => void;
}

function jobStatusClass(status: string): string {
  switch (status) {
    case "completed":
      return "bg-emerald-100 text-emerald-800";
    case "running":
      return "bg-indigo-100 text-indigo-800";
    case "queued":
      return "bg-amber-100 text-amber-800";
    default:
      return "bg-rose-100 text-rose-800";
  }
}

export const JobsAndReportsView: React.FC<JobsAndReportsViewProps> = ({
  sources: propSources,
  initialSourceId = "",
  onJobCompleted,
}) => {
  const [sources, setSources] = useState<SourceLite[]>(propSources ?? []);
  const [selectedSourceId, setSelectedSourceId] =
    useState<string>(initialSourceId);
  const [jobType, setJobType] = useState<JobType>("pii_scan");
  const [recoveryDryRun, setRecoveryDryRun] = useState<boolean>(true);

  const [jobs, setJobs] = useState<BackgroundJobResponse[]>([]);
  const [jobsTotal, setJobsTotal] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);

  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState<string>(getStoredApiKey());

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeJobIdsRef = useRef<Set<string>>(new Set());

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

  const loadAuthAndJobs = useCallback(async () => {
    try {
      const [authRes, jobsRes] = await Promise.all([
        fetchAuthStatus(),
        fetchBackgroundJobs({
          source_id: selectedSourceId || undefined,
          page: 1,
          page_size: 30,
        }),
      ]);
      setAuthStatus(authRes);
      setJobs(jobsRes.items);
      setJobsTotal(jobsRes.total);
      setError(null);

      // Fire parent refresh ONLY when a previously active job finishes
      const nextActiveIds = new Set(
        jobsRes.items
          .filter((j) => j.status === "queued" || j.status === "running")
          .map((j) => j.id)
      );
      let newlyFinished = false;
      activeJobIdsRef.current.forEach((id) => {
        if (!nextActiveIds.has(id)) {
          newlyFinished = true;
        }
      });
      activeJobIdsRef.current = nextActiveIds;
      if (newlyFinished) {
        onJobCompleted?.();
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load jobs or auth status."
      );
    }
  }, [selectedSourceId, onJobCompleted]);

  useEffect(() => {
    void loadAuthAndJobs();
  }, [loadAuthAndJobs]);

  const hasActiveJobs = jobs.some(
    (j) => j.status === "queued" || j.status === "running"
  );
  const hasFinishedJobs = jobs.some(
    (j) => j.status === "completed" || j.status === "failed"
  );

  useEffect(() => {
    if (!hasActiveJobs) return;
    const timer = window.setInterval(() => {
      void loadAuthAndJobs();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [hasActiveJobs, loadAuthAndJobs]);

  const handleSaveApiKey = async () => {
    setStoredApiKey(apiKeyInput);
    setNotice(apiKeyInput.trim() ? "API Key saved." : "API Key cleared.");
    await loadAuthAndJobs();
  };

  const handleLaunchJob = async () => {
    if (sources.length === 0) {
      setError("Add at least one data source before enqueuing background jobs.");
      return;
    }
    if (jobType !== "recovery_execute" && !selectedSourceId) {
      setError(`Select a specific data source to enqueue a '${jobType}' job.`);
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const params: Record<string, unknown> =
        jobType === "recovery_execute"
          ? { dry_run: recoveryDryRun, overwrite: false, only_approved: false }
          : jobType === "pii_scan"
          ? { auto_extract_missing: true, auto_flag_high_risk: true }
          : {};

      const created = await enqueueBackgroundJob({
        job_type: jobType,
        source_id: selectedSourceId || null,
        params,
      });
      setNotice(
        `Enqueued background job '${created.job_type}' (${created.id.slice(
          0,
          8
        )}). Auto-polling status...`
      );
      await loadAuthAndJobs();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to enqueue job.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleClearCompletedJobs = async () => {
    setClearing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await clearFinishedJobs(selectedSourceId || undefined);
      setNotice(`Cleared ${res.deleted_count} finished background job(s).`);
      await loadAuthAndJobs();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to clear finished jobs."
      );
    } finally {
      setClearing(false);
    }
  };

  const handleExport = async (
    kind: "html" | "json" | "csv_findings" | "csv_audit"
  ) => {
    setExporting(kind);
    setError(null);
    try {
      const src = selectedSourceId || undefined;
      if (kind === "html") {
        await openPrintableHtmlReport(src);
      } else if (kind === "json") {
        await downloadComplianceJson(src);
      } else if (kind === "csv_findings") {
        await downloadComplianceCsv("findings", src);
      } else {
        await downloadComplianceCsv("audit", src);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Report export failed.");
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Auth / RBAC Status Bar */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-semibold uppercase tracking-wide text-slate-500">
            Access Control (RBAC):
          </span>
          <span
            className={`rounded px-2 py-0.5 font-semibold ${
              authStatus?.rbac_enabled
                ? "bg-indigo-100 text-indigo-800"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            {authStatus?.rbac_enabled ? "ENFORCED" : "OPEN DEV MODE"}
          </span>
          {authStatus && (
            <span className="text-slate-700">
              Role: <strong className="uppercase">{authStatus.role}</strong>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="password"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder="Optional X-API-Key (when RBAC enabled)"
            className="w-64 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={() => void handleSaveApiKey()}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Apply Key
          </button>
        </div>
      </div>

      {/* Compliance & Audit Report Exporters */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Compliance &amp; Audit Report Exports
            </h2>
            <p className="text-sm text-slate-500">
              Download executive risk scores, masked PII findings, and SHA-256
              verified recovery audit proofs.
            </p>
          </div>
          <select
            value={selectedSourceId}
            onChange={(e) => setSelectedSourceId(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-800"
          >
            <option value="">All Sources ({sources.length})</option>
            {sources.map((src) => (
              <option key={src.id} value={src.id}>
                {src.name}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void handleExport("html")}
            disabled={exporting !== null}
            className="rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {exporting === "html"
              ? "Opening..."
              : "Open Printable HTML Report"}
          </button>
          <button
            type="button"
            onClick={() => void handleExport("csv_findings")}
            disabled={exporting !== null}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            {exporting === "csv_findings"
              ? "Downloading..."
              : "Download Findings CSV"}
          </button>
          <button
            type="button"
            onClick={() => void handleExport("csv_audit")}
            disabled={exporting !== null}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            {exporting === "csv_audit"
              ? "Downloading..."
              : "Download SHA-256 Audit CSV"}
          </button>
          <button
            type="button"
            onClick={() => void handleExport("json")}
            disabled={exporting !== null}
            className="rounded-md border border-indigo-300 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
          >
            {exporting === "json" ? "Downloading..." : "Download Full JSON"}
          </button>
        </div>
      </div>

      {/* Background Job Queue */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Background Job Queue ({jobsTotal})
            </h3>
            <p className="text-xs text-slate-500">
              Run heavy discovery scans, text extraction, PII scans, or recovery
              batches asynchronously without blocking the UI.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleClearCompletedJobs()}
              disabled={clearing || !hasFinishedJobs}
              className="rounded border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {clearing ? "Clearing..." : "Clear Completed Jobs"}
            </button>
            <button
              type="button"
              onClick={() => void loadAuthAndJobs()}
              className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Refresh Jobs
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-md bg-slate-50 p-3">
          <select
            value={jobType}
            onChange={(e) => setJobType(e.target.value as JobType)}
            disabled={sources.length === 0}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 disabled:opacity-50"
          >
            <option value="pii_scan">PII &amp; Secrets Compliance Scan</option>
            <option value="extract">Content Extraction (FTS5)</option>
            <option value="scan">Discovery Scan</option>
            <option value="recovery_execute">Recovery Manifest Execution</option>
          </select>

          {jobType === "recovery_execute" && (
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={recoveryDryRun}
                onChange={(e) => setRecoveryDryRun(e.target.checked)}
                disabled={sources.length === 0}
                className="rounded border-slate-300"
              />
              Dry-Run Only
            </label>
          )}

          <button
            type="button"
            onClick={() => void handleLaunchJob()}
            disabled={submitting || sources.length === 0}
            className="rounded-md bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Enqueuing..." : "Enqueue Background Job"}
          </button>

          {sources.length === 0 && (
            <span className="text-xs text-amber-700">
              Add a source first to enqueue background jobs.
            </span>
          )}
        </div>

        {notice && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-800">
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        {jobs.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            No background jobs recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Created</th>
                  <th className="px-3 py-2">Job Type</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Progress</th>
                  <th className="px-3 py-2">Role</th>
                  <th className="px-3 py-2">Result / Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {jobs.map((job) => (
                  <tr key={job.id}>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-600">
                      {new Date(job.created_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2 font-mono font-medium text-slate-900">
                      {job.job_type}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded px-2 py-0.5 font-semibold uppercase ${jobStatusClass(
                          job.status
                        )}`}
                      >
                        {job.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {job.progress_pct}%
                    </td>
                    <td className="px-3 py-2 uppercase text-slate-500">
                      {job.created_by || "system"}
                    </td>
                    <td className="max-w-md truncate px-3 py-2 font-mono text-[11px] text-slate-600">
                      {job.error_message
                        ? `ERROR: ${job.error_message}`
                        : job.result_json
                        ? JSON.stringify(job.result_json)
                        : "Waiting..."}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default JobsAndReportsView;