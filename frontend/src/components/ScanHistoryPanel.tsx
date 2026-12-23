import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FilterX,
  History,
  RefreshCw,
} from "lucide-react";
import { ApiError, apiClient } from "../api/client";
import type { ScanErrorResponse, ScanRunResponse } from "../types/api";
import {
  formatDateTime,
  formatDuration,
  getStatusBadgeClass,
} from "../utils/format";

interface ScanHistoryPanelProps {
  scans: ScanRunResponse[];
  recentErrors: ScanErrorResponse[];
  totalErrors: number;
  loading: boolean;
  onRefresh: () => void;
}

export function ScanHistoryPanel({
  scans,
  recentErrors,
  totalErrors,
  loading,
  onRefresh,
}: ScanHistoryPanelProps) {
  const [selectedScanId, setSelectedScanId] = useState<string | null>(null);
  const [scanErrors, setScanErrors] = useState<ScanErrorResponse[]>([]);
  const [loadingScanErrors, setLoadingScanErrors] = useState(false);
  const [scanErrorsErr, setScanErrorsErr] = useState<string | null>(null);

  const handleInspectScanErrors = async (scanId: string) => {
    setSelectedScanId(scanId);
    setLoadingScanErrors(true);
    setScanErrorsErr(null);
    try {
      const res = await apiClient.getScanErrors(scanId, 1, 50);
      setScanErrors(res.items);
    } catch (err: unknown) {
      setScanErrorsErr(
        err instanceof ApiError ? err.message : "Failed to load scan errors."
      );
    } finally {
      setLoadingScanErrors(false);
    }
  };

  const displayedErrors = selectedScanId ? scanErrors : recentErrors;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Scan History & Discovery Errors
          </h2>
          <p className="text-xs text-slate-500">
            Audit trail of every local folder scan run and isolated per-path
            errors.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSelectedScanId(null);
            onRefresh();
          }}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3.5">
          <History className="h-4 w-4 text-slate-500" />
          <h3 className="text-sm font-semibold text-slate-900">
            Recent Scan Runs
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Discovered</th>
                <th className="px-4 py-3">Supported</th>
                <th className="px-4 py-3">Unsupported</th>
                <th className="px-4 py-3">Errors</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3">Started</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {loading && scans.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    Loading scan history...
                  </td>
                </tr>
              ) : scans.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-xs text-slate-500"
                  >
                    No scans executed yet. Go to Data Sources and click{" "}
                    <span className="font-semibold text-slate-700">
                      Scan Now
                    </span>
                    .
                  </td>
                </tr>
              ) : (
                scans.map((scan) => (
                  <tr
                    key={scan.id}
                    className={`transition-colors hover:bg-slate-50 ${
                      selectedScanId === scan.id ? "bg-blue-50/50" : ""
                    }`}
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                      {scan.source_name}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${getStatusBadgeClass(
                          scan.status
                        )}`}
                      >
                        {scan.status.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold text-slate-800">
                      {scan.total_discovered}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-emerald-700">
                      {scan.supported_count}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      {scan.unsupported_count}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs">
                      {scan.error_count > 0 ? (
                        <button
                          type="button"
                          onClick={() => handleInspectScanErrors(scan.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 hover:bg-amber-100"
                        >
                          {scan.error_count} view
                        </button>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        {formatDuration(scan.started_at, scan.finished_at)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      {formatDateTime(scan.started_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              {selectedScanId
                ? "Errors for Selected Scan Run"
                : `Recent Discovery Errors (${totalErrors})`}
            </h3>
          </div>
          {selectedScanId && (
            <button
              type="button"
              onClick={() => setSelectedScanId(null)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <FilterX className="h-3.5 w-3.5" />
              Show All Recent Errors
            </button>
          )}
        </div>

        {loadingScanErrors ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Loading scan errors...
          </div>
        ) : scanErrorsErr ? (
          <div className="p-6 text-xs text-rose-700">{scanErrorsErr}</div>
        ) : displayedErrors.length === 0 ? (
          <div className="flex items-center justify-center gap-2 p-8 text-xs text-slate-500">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            No discovery errors recorded. All scanned paths were accessible.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {displayedErrors.map((err) => (
              <div key={err.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-amber-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-900">
                      {err.error_code}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium uppercase text-slate-600">
                      {err.error_stage}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500">
                    {formatDateTime(err.occurred_at)}
                  </span>
                </div>
                <p className="mt-1.5 break-all font-mono text-xs text-slate-800">
                  {err.target_path}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {err.error_message}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}