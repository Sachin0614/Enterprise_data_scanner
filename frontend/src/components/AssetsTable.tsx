import React, { useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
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

function triageStyle(status: string): { pill: string; dot: string } {
  switch (status) {
    case "corrupted":
      return {
        pill: "bg-rose-50 text-rose-700 ring-1 ring-rose-200",
        dot: "bg-rose-500",
      };
    case "flagged":
      return {
        pill: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
        dot: "bg-amber-500",
      };
    case "quarantined":
      return {
        pill: "bg-sky-50 text-sky-800 ring-1 ring-sky-200",
        dot: "bg-sky-500",
      };
    default:
      return {
        pill: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
        dot: "bg-emerald-500",
      };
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
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const updateFilter = (patch: Partial<AssetFilterState>) => {
    onFiltersChange({ ...filters, ...patch });
  };

  const activeFilterCount = [
    filters.search,
    filters.category,
    filters.isSupported,
    filters.triageStatus,
    filters.discoveryStatus,
  ].filter(Boolean).length;

  const resetFilters = () => {
    onFiltersChange({
      search: "",
      category: "",
      isSupported: "",
      discoveryStatus: "",
      triageStatus: "",
    });
  };

  const copyHash = async (
    e: React.MouseEvent,
    assetId: string,
    hash: string | null
  ) => {
    e.stopPropagation();
    if (!hash) return;
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedId(assetId);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === assetId ? null : cur));
      }, 1400);
    } catch {
      // Clipboard API may be blocked in restricted browser contexts
    }
  };

  const startIdx = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIdx = Math.min(total, startIdx + Math.max(0, items.length - 1));

  return (
    <div className="eds-card-3d eds-fade-up rounded-2xl overflow-hidden">
      {/* Filter Toolbar */}
      <div className="p-3.5 border-b border-slate-200/80 bg-white/80 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[230px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => updateFilter({ search: e.target.value })}
            placeholder="Search filename, relative path, or extension..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/80 pl-9 pr-8 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition"
          />
          {filters.search && (
            <button
              type="button"
              onClick={() => updateFilter({ search: "" })}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <select
          value={filters.category}
          onChange={(e) => updateFilter({ category: e.target.value })}
          className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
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
          className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
        >
          <option value="">All Support</option>
          <option value="true">Supported</option>
          <option value="false">Unsupported</option>
        </select>

        <select
          value={filters.triageStatus}
          onChange={(e) => updateFilter({ triageStatus: e.target.value })}
          className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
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
          className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
        >
          <option value="">All Discovery</option>
          <option value="discovered">Discovered</option>
          <option value="missing">Missing</option>
        </select>

        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-2.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition"
          >
            <RotateCcw className="w-3 h-3" />
            Reset ({activeFilterCount})
          </button>
        )}
      </div>

      {/* Data Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 z-10">
            <tr className="bg-slate-50/95 backdrop-blur-sm border-b border-slate-200/80 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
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
              Array.from({ length: 8 }).map((_, idx) => (
                <tr key={`skel-${idx}`}>
                  <td className="px-4 py-3">
                    <div className="eds-shimmer h-3.5 w-44 rounded mb-1.5" />
                    <div className="eds-shimmer h-2.5 w-64 rounded" />
                  </td>
                  <td className="px-4 py-3">
                    <div className="eds-shimmer h-4 w-20 rounded" />
                  </td>
                  <td className="px-4 py-3">
                    <div className="eds-shimmer h-3.5 w-14 rounded" />
                  </td>
                  <td className="px-4 py-3">
                    <div className="eds-shimmer h-3.5 w-24 rounded" />
                  </td>
                  <td className="px-4 py-3">
                    <div className="eds-shimmer h-5 w-16 rounded-full" />
                  </td>
                  <td className="px-4 py-3">
                    <div className="eds-shimmer h-3.5 w-28 rounded" />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="eds-shimmer h-4 w-12 rounded ml-auto" />
                  </td>
                </tr>
              ))
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-14 text-center">
                  <div className="text-sm font-semibold text-slate-700">
                    No matching assets found
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Adjust your search terms or reset active filters to view all indexed assets.
                  </p>
                </td>
              </tr>
            ) : (
              items.map((asset) => {
                const badge = triageStyle(asset.triage_status);
                const isCopied = copiedId === asset.id;

                return (
                  <tr
                    key={asset.id}
                    className="group hover:bg-blue-50/45 transition-colors cursor-pointer"
                    onClick={() => onSelectAsset(asset.id)}
                  >
                    <td className="px-4 py-3 max-w-md border-l-2 border-l-transparent group-hover:border-l-blue-500 transition-colors">
                      <div
                        className="font-semibold text-slate-900 truncate text-[13px]"
                        title={asset.name}
                      >
                        {asset.name}
                      </div>
                      <div
                        className="text-[11px] text-slate-500 font-mono truncate mt-0.5"
                        title={`${asset.source_name} / ${asset.relative_path}`}
                      >
                        {asset.source_name} / {asset.relative_path}
                      </div>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 capitalize">
                        {asset.category}
                        {asset.is_supported && (
                          <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 text-[9.5px] font-bold uppercase tracking-wide">
                            OK
                          </span>
                        )}
                      </span>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-700 font-mono tabular-nums">
                      {formatBytes(asset.size_bytes)}
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      {asset.content_sha256 ? (
                        <button
                          type="button"
                          onClick={(e) => copyHash(e, asset.id, asset.content_sha256)}
                          title="Copy full SHA-256 hash"
                          className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-mono text-slate-600 bg-slate-100/80 hover:bg-blue-50 hover:text-blue-700 transition"
                        >
                          <span>{shortHash(asset.content_sha256)}</span>
                          {isCopied ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3 opacity-60" />
                          )}
                        </button>
                      ) : (
                        <span className="text-xs font-mono text-slate-400">—</span>
                      )}
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full capitalize ${badge.pill}`}
                        title={asset.triage_reason ?? undefined}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                        {asset.triage_status}
                      </span>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500 tabular-nums">
                      {formatDate(asset.source_modified_at)}
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectAsset(asset.id);
                        }}
                        className="rounded-lg px-2.5 py-1 text-xs font-semibold text-blue-600 bg-blue-50/0 group-hover:bg-blue-50 hover:text-blue-800 transition"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="px-4 py-3 border-t border-slate-200/80 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span className="tabular-nums">
          Showing{" "}
          <strong>
            {startIdx.toLocaleString()}–{endIdx.toLocaleString()}
          </strong>{" "}
          of <strong>{total.toLocaleString()}</strong> assets · Page{" "}
          <strong>{page}</strong> of <strong>{totalPages}</strong>
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="eds-btn-surface inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Previous
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="eds-btn-surface inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Next
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};