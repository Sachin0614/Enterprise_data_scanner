import React from "react";
import type { DuplicateGroupResponse } from "../types/api";
import { formatBytes, shortHash } from "../utils/format";

interface DuplicatesPanelProps {
  groups: DuplicateGroupResponse[];
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  onPageChange: (page: number) => void;
  onSelectAsset: (assetId: string) => void;
}

export const DuplicatesPanel: React.FC<DuplicatesPanelProps> = ({
  groups,
  total,
  page,
  pageSize,
  loading,
  onPageChange,
  onSelectAsset,
}) => {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">
          Exact Content Duplicates (SHA-256)
        </h2>
        <p className="text-xs text-slate-500">
          Files with identical SHA-256 digests, sorted by reclaimable storage.
        </p>
      </div>

      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-400">
          Analyzing duplicate groups…
        </div>
      ) : groups.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            No duplicate files detected.
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Run a fresh scan on your sources to compute SHA-256 digests for all files.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <div
              key={group.content_sha256}
              className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
            >
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {group.sample_name}
                  </div>
                  <div className="text-xs font-mono text-slate-500">
                    SHA-256: {shortHash(group.content_sha256, 24)}
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                    {group.file_count} copies
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 font-semibold">
                    Reclaimable: {formatBytes(group.wasted_bytes)}
                  </span>
                  <span className="text-slate-500">
                    Total: {formatBytes(group.total_size_bytes)}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {group.assets.map((asset) => (
                  <div
                    key={asset.id}
                    className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-800 truncate">
                        {asset.name}
                      </div>
                      <div className="text-xs font-mono text-slate-500 truncate">
                        {asset.canonical_path}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectAsset(asset.id)}
                      className="shrink-0 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-white"
                    >
                      Inspect / Queue
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}

          <div className="flex items-center justify-between text-xs text-slate-600 pt-2">
            <span>
              Page {page} of {totalPages} ({total.toLocaleString()} duplicate groups)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => onPageChange(page - 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-medium disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => onPageChange(page + 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-medium disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};