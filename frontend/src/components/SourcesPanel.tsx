import React, { useState } from "react";
import { apiClient } from "../api/client";
import type { SourceResponse } from "../types/api";
import { formatBytes, formatDate } from "../utils/format";

interface SourcesPanelProps {
  sources: SourceResponse[];
  scanningSourceId: string | null;
  onAddSourceClick: () => void;
  onScanSource: (sourceId: string) => void;
  onDeleteSource: (sourceId: string) => void;
  onSourceUpdated: () => void;
}

export const SourcesPanel: React.FC<SourcesPanelProps> = ({
  sources,
  scanningSourceId,
  onAddSourceClick,
  onScanSource,
  onDeleteSource,
  onSourceUpdated,
}) => {
  const [editingSource, setEditingSource] = useState<SourceResponse | null>(null);
  const [ignoreText, setIgnoreText] = useState("");
  const [maxDepth, setMaxDepth] = useState("");
  const [maxSizeMb, setMaxSizeMb] = useState("");
  const [savingRules, setSavingRules] = useState(false);
  const [rulesError, setRulesError] = useState<string | null>(null);

  const openRulesEditor = (src: SourceResponse) => {
    setEditingSource(src);
    setIgnoreText((src.ignore_patterns_json || []).join(", "));
    setMaxDepth(src.max_depth !== null ? String(src.max_depth) : "");
    setMaxSizeMb(
      src.max_file_size_bytes !== null
        ? String(Math.max(1, Math.round(src.max_file_size_bytes / (1024 * 1024))))
        : ""
    );
    setRulesError(null);
  };

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSource) return;
    setSavingRules(true);
    setRulesError(null);
    try {
      const patterns = ignoreText
        .split(/[\n,]/)
        .map((p) => p.trim())
        .filter(Boolean);
      const parsedDepth = maxDepth.trim() ? Number(maxDepth) : null;
      const parsedSizeBytes = maxSizeMb.trim()
        ? Math.round(Number(maxSizeMb) * 1024 * 1024)
        : null;

      await apiClient.updateSourceRules(editingSource.id, {
        ignore_patterns: patterns,
        max_depth: parsedDepth && parsedDepth > 0 ? parsedDepth : null,
        max_file_size_bytes:
          parsedSizeBytes && parsedSizeBytes > 0 ? parsedSizeBytes : null,
      });
      setEditingSource(null);
      onSourceUpdated();
    } catch (err) {
      setRulesError(
        err instanceof Error ? err.message : "Failed to save scan rules."
      );
    } finally {
      setSavingRules(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Data Sources &amp; Noise Rules
          </h2>
          <p className="text-xs text-slate-500">
            Configure ignore globs, max folder depth, and file size caps per source.
          </p>
        </div>
        <button
          type="button"
          onClick={onAddSourceClick}
          className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
        >
          + Add Folder Source
        </button>
      </div>

      {sources.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            No data sources registered yet.
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Add a local Windows folder to start read-only discovery and SHA-256 hashing.
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {sources.map((src) => {
            const isScanning = scanningSourceId === src.id;
            return (
              <div
                key={src.id}
                className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-900">
                        {src.name}
                      </h3>
                      <span
                        className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                          src.status === "active"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {src.status}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-slate-600 break-all">
                      {src.normalized_location}
                    </p>
                    <div className="flex flex-wrap gap-4 text-xs text-slate-500 pt-1">
                      <span>
                        Assets: <strong className="text-slate-800">{src.asset_count.toLocaleString()}</strong>
                      </span>
                      <span>
                        Last Scan: <strong className="text-slate-800">{formatDate(src.last_scanned_at)}</strong>
                      </span>
                      <span>
                        Max Depth: <strong className="text-slate-800">{src.max_depth ?? "Unlimited"}</strong>
                      </span>
                      <span>
                        Max Size:{" "}
                        <strong className="text-slate-800">
                          {src.max_file_size_bytes
                            ? formatBytes(src.max_file_size_bytes)
                            : "Unlimited"}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openRulesEditor(src)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Edit Rules
                    </button>
                    <button
                      type="button"
                      disabled={isScanning}
                      onClick={() => onScanSource(src.id)}
                      className="px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {isScanning ? "Scanning…" : "Run Scan"}
                    </button>
                    <button
                      type="button"
                      disabled={isScanning}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Delete source "${src.name}" and all its indexed assets?`
                          )
                        ) {
                          onDeleteSource(src.id);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                <div className="mt-3 pt-3 border-t border-slate-100">
                  <span className="text-xs font-medium text-slate-500 mr-2">
                    Ignore Patterns:
                  </span>
                  {src.ignore_patterns_json.length === 0 ? (
                    <span className="text-xs text-slate-400">None</span>
                  ) : (
                    <div className="inline-flex flex-wrap gap-1.5 mt-1">
                      {src.ignore_patterns_json.map((pat) => (
                        <span
                          key={pat}
                          className="text-xs font-mono bg-slate-100 text-slate-700 px-2 py-0.5 rounded"
                        >
                          {pat}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editingSource && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Edit Scan Rules — {editingSource.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingSource(null)}
                className="text-slate-400 hover:text-slate-600 text-sm"
              >
                Close
              </button>
            </div>
            <form onSubmit={handleSaveRules} className="p-6 space-y-4">
              {rulesError && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-sm text-rose-700">
                  {rulesError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ignore Patterns (comma or newline separated)
                </label>
                <textarea
                  rows={3}
                  value={ignoreText}
                  onChange={(e) => setIgnoreText(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Max Depth
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={maxDepth}
                    onChange={(e) => setMaxDepth(e.target.value)}
                    placeholder="Unlimited"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Max File Size (MB)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={maxSizeMb}
                    onChange={(e) => setMaxSizeMb(e.target.value)}
                    placeholder="Unlimited"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingSource(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRules}
                  className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  {savingRules ? "Saving…" : "Save Rules"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};