import React, { useCallback, useEffect, useState } from "react";
import {
  executeRecovery,
  fetchRecoveryAuditLogs,
  fetchSourcesLite,
} from "../api/phase3Client";
import type {
  RecoveryAuditLog,
  RecoveryExecuteResponse,
  SourceLite,
} from "../types/phase3";

interface RecoveryExecutionViewProps {
  sources?: SourceLite[];
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const RecoveryExecutionView: React.FC<RecoveryExecutionViewProps> = ({
  sources: propSources,
}) => {
  const [sources, setSources] = useState<SourceLite[]>(propSources ?? []);
  const [selectedSourceId, setSelectedSourceId] = useState<string>("");
  const [overwrite, setOverwrite] = useState<boolean>(false);
  const [onlyApproved, setOnlyApproved] = useState<boolean>(false);
  const [auditFilterDryRun, setAuditFilterDryRun] = useState<string>("all");

  const [running, setRunning] = useState<boolean>(false);
  const [lastRun, setLastRun] = useState<RecoveryExecuteResponse | null>(null);
  const [auditLogs, setAuditLogs] = useState<RecoveryAuditLog[]>([]);
  const [auditTotal, setAuditTotal] = useState<number>(0);
  const [loadingLogs, setLoadingLogs] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (propSources && propSources.length > 0) {
      setSources(propSources);
      return;
    }
    fetchSourcesLite()
      .then((list) => setSources(list))
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Failed to load sources.");
      });
  }, [propSources]);

  const loadAuditLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const dryRunParam =
        auditFilterDryRun === "all"
          ? null
          : auditFilterDryRun === "dry_run";
      const res = await fetchRecoveryAuditLogs({
        source_id: selectedSourceId || undefined,
        dry_run: dryRunParam,
        page: 1,
        page_size: 50,
      });
      setAuditLogs(res.items);
      setAuditTotal(res.total);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to load audit logs."
      );
    } finally {
      setLoadingLogs(false);
    }
  }, [selectedSourceId, auditFilterDryRun]);

  useEffect(() => {
    void loadAuditLogs();
  }, [loadAuditLogs]);

  const handleRun = async (dryRun: boolean) => {
    if (!dryRun) {
      const confirmed = window.confirm(
        "Execute live non-destructive recovery actions now? Files will be copied/quarantined to target paths and SHA-256 verified."
      );
      if (!confirmed) return;
    }

    setError(null);
    setRunning(true);
    try {
      const res = await executeRecovery({
        source_id: selectedSourceId || null,
        dry_run: dryRun,
        overwrite,
        only_approved: onlyApproved,
      });
      setLastRun(res);
      await loadAuditLogs();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Recovery execution failed."
      );
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Safe Recovery Execution Engine
            </h2>
            <p className="text-sm text-slate-500">
              Preview with Dry-Run or execute non-destructive Copy / Quarantine
              / Restore / Verify jobs with post-transfer SHA-256 integrity
              checks.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleRun(true)}
              disabled={running}
              className="rounded-md border border-indigo-600 bg-white px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
            >
              {running ? "Running..." : "Run Dry-Run Preview"}
            </button>
            <button
              type="button"
              onClick={() => handleRun(false)}
              disabled={running}
              className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {running ? "Executing..." : "Execute Live Recovery"}
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-4">
          <select
            value={selectedSourceId}
            onChange={(e) => setSelectedSourceId(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-800"
          >
            <option value="">All Sources</option>
            {sources.map((src) => (
              <option key={src.id} value={src.id}>
                {src.name}
              </option>
            ))}
          </select>

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={onlyApproved}
              onChange={(e) => setOnlyApproved(e.target.checked)}
              className="rounded border-slate-300"
            />
            Approved items only
          </label>

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={overwrite}
              onChange={(e) => setOverwrite(e.target.checked)}
              className="rounded border-slate-300"
            />
            Allow target overwrite
          </label>
        </div>

        {error && (
          <div className="mt-4 rounded-md border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700">
            {error}
          </div>
        )}
      </div>

      {lastRun && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Latest Run Summary ({lastRun.dry_run ? "DRY-RUN" : "LIVE"})
            </h3>
            <div className="flex gap-3 text-xs">
              <span className="rounded bg-slate-100 px-2.5 py-1 text-slate-800">
                Selected: <strong>{lastRun.total_selected}</strong>
              </span>
              <span className="rounded bg-emerald-100 px-2.5 py-1 text-emerald-800">
                Succeeded: <strong>{lastRun.succeeded_count}</strong>
              </span>
              <span className="rounded bg-amber-100 px-2.5 py-1 text-amber-800">
                Skipped: <strong>{lastRun.skipped_count}</strong>
              </span>
              <span className="rounded bg-rose-100 px-2.5 py-1 text-rose-800">
                Failed: <strong>{lastRun.failed_count}</strong>
              </span>
            </div>
          </div>

          {lastRun.results.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">
              No planned/approved manifest items matched the current filter.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Asset</th>
                    <th className="px-3 py-2">Action</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">SHA-256</th>
                    <th className="px-3 py-2">Size</th>
                    <th className="px-3 py-2">Target Path</th>
                    <th className="px-3 py-2">Message</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lastRun.results.map((r) => (
                    <tr key={r.audit_log_id}>
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {r.asset_name}
                      </td>
                      <td className="px-3 py-2 uppercase text-slate-700">
                        {r.action_type}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded px-2 py-0.5 font-medium ${
                            r.status === "completed" || r.status === "dry_run_ok"
                              ? "bg-emerald-100 text-emerald-800"
                              : r.status === "skipped"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        {r.hash_verified === true
                          ? "Verified"
                          : r.hash_verified === false
                          ? "MISMATCH"
                          : "—"}
                      </td>
                      <td className="px-3 py-2">
                        {formatBytes(r.bytes_transferred)}
                      </td>
                      <td className="max-w-xs truncate px-3 py-2 font-mono text-[11px] text-slate-600">
                        {r.target_path}
                      </td>
                      <td className="px-3 py-2 text-slate-600">
                        {r.message || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Immutable Recovery Audit Log ({auditTotal})
          </h3>
          <div className="flex items-center gap-2">
            <select
              value={auditFilterDryRun}
              onChange={(e) => setAuditFilterDryRun(e.target.value)}
              className="rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-700"
            >
              <option value="all">All Runs</option>
              <option value="live">Live Only</option>
              <option value="dry_run">Dry-Run Only</option>
            </select>
            <button
              type="button"
              onClick={() => void loadAuditLogs()}
              disabled={loadingLogs}
              className="rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
            >
              Refresh
            </button>
          </div>
        </div>

        {loadingLogs ? (
          <p className="py-6 text-center text-sm text-slate-500">
            Loading audit logs...
          </p>
        ) : auditLogs.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            No recovery execution audit records yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Executed At</th>
                  <th className="px-3 py-2">Mode</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Integrity</th>
                  <th className="px-3 py-2">Bytes</th>
                  <th className="px-3 py-2">Target</th>
                  <th className="px-3 py-2">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-600">
                      {new Date(log.executed_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                          log.dry_run
                            ? "bg-slate-100 text-slate-700"
                            : "bg-indigo-100 text-indigo-800"
                        }`}
                      >
                        {log.dry_run ? "DRY" : "LIVE"}
                      </span>
                    </td>
                    <td className="px-3 py-2 uppercase text-slate-700">
                      {log.action_type}
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-800">
                      {log.status}
                    </td>
                    <td className="px-3 py-2">
                      {log.hash_verified === true
                        ? "SHA-256 OK"
                        : log.hash_verified === false
                        ? "FAILED"
                        : "—"}
                    </td>
                    <td className="px-3 py-2">
                      {formatBytes(log.bytes_transferred)}
                    </td>
                    <td className="max-w-xs truncate px-3 py-2 font-mono text-[11px] text-slate-600">
                      {log.target_path}
                    </td>
                    <td className="px-3 py-2 text-slate-600">
                      {log.message || "—"}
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

export default RecoveryExecutionView;