import {
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  Filter,
  RotateCcw,
  Search,
} from "lucide-react";
import type {
  AssetQueryParams,
  AssetSummaryResponse,
  SourceResponse,
} from "../types/api";
import {
  formatBytes,
  formatDateTime,
  getCategoryBadgeClass,
  getStatusBadgeClass,
} from "../utils/format";

interface AssetsTableProps {
  assets: AssetSummaryResponse[];
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  sources: SourceResponse[];
  filters: AssetQueryParams;
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  onFilterChange: (next: Partial<AssetQueryParams>) => void;
  onResetFilters: () => void;
  onPageChange: (page: number) => void;
  onSelectAsset: (assetId: string) => void;
}

export function AssetsTable({
  assets,
  total,
  page,
  pageSize,
  loading,
  sources,
  filters,
  searchInput,
  onSearchInputChange,
  onFilterChange,
  onResetFilters,
  onPageChange,
  onSelectAsset,
}: AssetsTableProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const startIdx = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIdx = Math.min(total, page * pageSize);

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      filters.source_id ||
      filters.category ||
      filters.is_supported !== "" ||
      filters.discovery_status
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => onSearchInputChange(e.target.value)}
              placeholder="Search filename, extension, or path..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
              <Filter className="h-3.5 w-3.5" />
              Filters:
            </span>

            <select
              value={filters.source_id ?? ""}
              onChange={(e) =>
                onFilterChange({ source_id: e.target.value, page: 1 })
              }
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              <option value="">All Sources</option>
              {sources.map((src) => (
                <option key={src.id} value={src.id}>
                  {src.name}
                </option>
              ))}
            </select>

            <select
              value={filters.category ?? ""}
              onChange={(e) =>
                onFilterChange({ category: e.target.value, page: 1 })
              }
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              <option value="">All Categories</option>
              <option value="tabular">Tabular</option>
              <option value="document">Document</option>
              <option value="unsupported">Unsupported</option>
              <option value="unknown">Unknown</option>
            </select>

            <select
              value={
                filters.is_supported === "" || filters.is_supported === undefined
                  ? ""
                  : String(filters.is_supported)
              }
              onChange={(e) => {
                const val = e.target.value;
                onFilterChange({
                  is_supported: val === "" ? "" : val === "true",
                  page: 1,
                });
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              <option value="">All Support</option>
              <option value="true">Supported Only</option>
              <option value="false">Unsupported Only</option>
            </select>

            <select
              value={filters.discovery_status ?? ""}
              onChange={(e) =>
                onFilterChange({ discovery_status: e.target.value, page: 1 })
              }
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              <option value="">All Statuses</option>
              <option value="discovered">Discovered</option>
              <option value="missing">Missing</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">File / Relative Path</th>
              <th className="px-4 py-3">Source</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Support</th>
              <th className="px-4 py-3">Size</th>
              <th className="px-4 py-3">Modified</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 bg-white">
            {loading ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-12 text-center text-sm text-slate-500"
                >
                  Loading discovered assets...
                </td>
              </tr>
            ) : assets.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center">
                  <div className="mx-auto flex max-w-md flex-col items-center">
                    <div className="rounded-full bg-slate-100 p-3 text-slate-400">
                      <FileText className="h-6 w-6" />
                    </div>
                    <p className="mt-3 text-sm font-medium text-slate-800">
                      No assets found
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {hasActiveFilters
                        ? "Try adjusting or clearing your search and filters."
                        : "Register a local folder in Data Sources and run a scan to populate your inventory."}
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              assets.map((asset) => (
                <tr
                  key={asset.id}
                  className="transition-colors hover:bg-slate-50/80"
                >
                  <td className="max-w-xs px-4 py-3">
                    <div className="truncate font-medium text-slate-900">
                      {asset.name}
                    </div>
                    <div
                      className="truncate text-xs text-slate-500"
                      title={asset.canonical_path}
                    >
                      {asset.relative_path}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-slate-700">
                    {asset.source_name}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium capitalize ${getCategoryBadgeClass(
                        asset.category
                      )}`}
                    >
                      {asset.category}
                      {asset.extension ? ` (${asset.extension})` : ""}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${
                        asset.is_supported
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-slate-200 bg-slate-100 text-slate-600"
                      }`}
                    >
                      {asset.is_supported ? "Supported" : "Unsupported"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                    {formatBytes(asset.size_bytes)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                    {formatDateTime(asset.source_modified_at)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${getStatusBadgeClass(
                        asset.discovery_status
                      )}`}
                    >
                      {asset.discovery_status}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => onSelectAsset(asset.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View Metadata
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-600 sm:flex-row">
        <div>
          Showing <span className="font-semibold text-slate-900">{startIdx}</span>–
          <span className="font-semibold text-slate-900">{endIdx}</span> of{" "}
          <span className="font-semibold text-slate-900">{total}</span> assets
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => onPageChange(page - 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Previous
          </button>
          <span className="px-2 font-medium text-slate-700">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => onPageChange(page + 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}