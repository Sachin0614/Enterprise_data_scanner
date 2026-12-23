import React from "react";
import type { AssetSummaryResponse } from "../types/api";
import { formatBytes, formatDate, shortHash } from "../utils/format";

export interface AssetFilterState {
  search: string;
  category: string;
  isSupported: string;
  discoveryStatus: string;
  triageStatus: string;
}

interface AssetsTableProps {
  items: AssetSummaryResponse[];
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  filters: AssetFilterState;
  onFiltersChange: (next: AssetFilterState) => void;
  onPageChange: (page: number) => void;
  onSelectAsset: (assetId: string) => void;
}

function triageBadgeClass(status: string): string {
  switch (status) {
    case "corrupted":
      return "bg-rose-100 text-rose-800 border-rose-200";
    case "flagged":
      return "bg-amber-100 text-amber-800 border-amber-200";
    case "quarantined":
      return "bg-purple-100 text-purple-800 border-purple-200";
    default:
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
}

export const AssetsTable: React.FC<AssetsTableProps> = ({
  items,
  total,
  page,
  pageSize,
  loading,
  filters,
  onFiltersChange,
  onPageChange,
  onSelectAsset,
}) => {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const updateFilter = (patch: Partial<AssetFilterState>) => {
    onFiltersChange({ ...filters, ...patch });
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
        <input
          type="text"
          value={filters.search}
          onChange={(e) => updateFilter({ search: e.target.value })}
          placeholder="Search filename, relative path, or extension…"
          className="flex-1 min-w-[220px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />

        <select
          value={filters.category}
          onChange={(e) => updateFilter({ category: e.target.value })}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="">All Categories</option>
          <option value="tabular">Tabular</option>
          <option value="document">Document</option>
          <option value="unsupported">Unsupported</option>
          <option value="unknown">Unknown</option>
        </select>

        <select
          value={filters.isSupported}
          onChange={(e) => updateFilter({ isSupported: e.target.value })}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="">All Support</option>
          <option value="true">Supported</option>
          <option value="false">Unsupported</option>
        </select>

        <select
          value={filters.triageStatus}
          onChange={(e) => updateFilter({ triageStatus: e.target.value })}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="">All Triage</option>
          <option value="healthy">Healthy</option>
          <option value="flagged">Flagged</option>
          <option value="corrupted">Corrupted</option>
          <option value="quarantined">Quarantined</option>
        </select>

        <select
          value={filters.discoveryStatus}
          onChange={(e) => updateFilter({ discoveryStatus: e.target.value })}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="">All Discovery</option>
          <option value="discovered">Discovered</option>
          <option value="missing">Missing</option>
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <th className="px-4 py-3">Asset</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Size</th>
              <th className="px-4 py-3">SHA-256</th>
              <th className="px-4 py-3">Triage</th>
              <th className="px-4 py-3">Modified</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                  Loading assets…
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                  No assets match the current filters.
                </td>
              </tr>
            ) : (
              items.map((asset) => (
                <tr
                  key={asset.id}
                  className="hover:bg-slate-50/80 transition cursor-pointer"
                  onClick={() => onSelectAsset(asset.id)}
                >
                  <td className="px-4 py-3 max-w-sm">
                    <div className="font-medium text-slate-900 truncate">
                      {asset.name}
                    </div>
                    <div className="text-xs text-slate-500 font-mono truncate">
                      {asset.source_name} / {asset.relative_path}
                    </div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 capitalize">
                      {asset.category}
                      {asset.is_supported && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-semibold uppercase">
                          OK
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-700 font-mono">
                    {formatBytes(asset.size_bytes)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-xs font-mono text-slate-500">
                    {shortHash(asset.content_sha256)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`inline-block text-xs font-semibold px-2 py-0.5 rounded-full border capitalize ${triageBadgeClass(
                        asset.triage_status
                      )}`}
                      title={asset.triage_reason ?? undefined}
                    >
                      {asset.triage_status}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500">
                    {formatDate(asset.source_modified_at)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-right">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectAsset(asset.id);
                      }}
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
        <span>
          Showing <strong>{items.length}</strong> of{" "}
          <strong>{total.toLocaleString()}</strong> assets (Page {page} of{" "}
          {totalPages})
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-medium hover:bg-slate-100 disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-medium hover:bg-slate-100 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
};