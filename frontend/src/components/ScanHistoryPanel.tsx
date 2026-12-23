import React from "react";
import type { ScanErrorResponse, ScanRunResponse } from "../types/api";
import { formatDate } from "../utils/format";

interface ScanHistoryPanelProps {
  scans: ScanRunResponse[];
  errors: ScanErrorResponse[];
  loading: boolean;
}

export const ScanHistoryPanel: React.FC<ScanHistoryPanelProps> = ({
  scans,
  errors,
  loading,
}) => {
  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Recent Discovery Scans
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Discovered</th>
                <th className="px-4 py-3">Supported</th>
                <th className="px-4 py-3">Errors</th>
                <th className="px-4 py-3">Started</th>
                <th className="px-4 py-3">Finished</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Loading scan history…
                  </td>
                </tr>
              ) : scans.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No scan runs recorded yet.
                  </td>
                </tr>
              ) : (
                scans.map((run) => (
                  <tr key={run.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {run.source_name || run.source_id}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                          run.status === "completed"
                            ? "bg-emerald-50 text-emerald-700"
                            : run.status === "failed"
                              ? "bg-rose-50 text-rose-700"
                              : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {run.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {run.total_discovered.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-emerald-700">
                      {run.supported_count.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-rose-700">
                      {run.error_count.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatDate(run.started_at)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatDate(run.finished_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">
            Recent Scan Errors ({errors.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Target Path</th>
                <th className="px-4 py-3">Message</th>
                <th className="px-4 py-3">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {errors.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    No scan errors recorded.
                  </td>
                </tr>
              ) : (
                errors.map((err) => (
                  <tr key={err.id}>
                    <td className="px-4 py-3 whitespace-nowrap text-xs font-mono font-semibold text-rose-700">
                      {err.error_code}
                    </td>
                    <td className="px-4 py-3 max-w-xs text-xs font-mono text-slate-700 truncate">
                      {err.target_path}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {err.error_message}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500">
                      {formatDate(err.occurred_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};