import React from "react";
import { apiClient } from "../api/client";
import type {
  RecoveryItemStatus,
  RecoveryManifestItemResponse,
} from "../types/api";
import { formatBytes, formatDate } from "../utils/format";

interface RecoveryPanelProps {
  items: RecoveryManifestItemResponse[];
  total: number;
  loading: boolean;
  sourceIdFilter: string;
  statusFilter: string;
  onStatusFilterChange: (status: string) => void;
  onUpdateStatus: (itemId: string, status: RecoveryItemStatus) => void;
  onDeleteItem: (itemId: string) => void;
}

export const RecoveryPanel: React.FC<RecoveryPanelProps> = ({
  items,
  total,
  loading,
  sourceIdFilter,
  statusFilter,
  onStatusFilterChange,
  onUpdateStatus,
  onDeleteItem,
}) => {
  const exportParams = {
    source_id: sourceIdFilter || undefined,
    status: statusFilter || undefined,
  };
  const csvUrl = apiClient.getRecoveryExportUrl("csv", exportParams);
  const jsonUrl = apiClient.getRecoveryExportUrl("json", exportParams);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Recovery Manifest Queue
          </h2>
          <p className="text-xs text-slate-500">
            Plan copy, quarantine, restore, or verification actions and export as CSV or JSON.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white font-medium"
          >
            <option value="">All Statuses</option>
            <option value="planned">Planned</option>
            <option value="approved">Approved</option>
            <option value="completed">Completed</option>
            <option value="skipped">Skipped</option>
            <option value="failed">Failed</option>
          </select>

          <a
            href={csvUrl}
            download="recovery_manifest.csv"
            className="px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
          >
            Export CSV
          </a>
          <a
            href={jsonUrl}
            download="recovery_manifest.json"
            className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
          >
            Export JSON
          </a>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Asset &amp; Source Path</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Target Path</th>
                <th className="px-4 py-3">Size</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    Loading recovery manifest…
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    No recovery items queued yet. Open any asset in Inventory or Duplicates to queue an action.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 max-w-xs">
                      <div className="font-medium text-slate-900 truncate">
                        {item.asset_name}
                      </div>
                      <div className="text-xs font-mono text-slate-500 truncate">
                        {item.canonical_path}
                      </div>
                      {item.notes && (
                        <div className="text-xs text-slate-600 mt-0.5 italic">
                          {item.notes}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-xs font-semibold uppercase">
                        {item.action_type}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-xs text-xs font-mono text-slate-700 truncate">
                      {item.target_path}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs font-mono text-slate-600">
                      {formatBytes(item.size_bytes)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <select
                        value={item.status}
                        onChange={(e) =>
                          onUpdateStatus(
                            item.id,
                            e.target.value as RecoveryItemStatus
                          )
                        }
                        className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium bg-white"
                      >
                        <option value="planned">Planned</option>
                        <option value="approved">Approved</option>
                        <option value="completed">Completed</option>
                        <option value="skipped">Skipped</option>
                        <option value="failed">Failed</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500">
                      {formatDate(item.created_at)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteItem(item.id)}
                        className="text-xs font-semibold text-rose-600 hover:text-rose-800"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 text-xs text-slate-500">
          Total manifest items: <strong>{total.toLocaleString()}</strong>
        </div>
      </div>
    </div>
  );
};