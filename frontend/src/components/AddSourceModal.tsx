import React, { useState } from "react";
import { apiClient } from "../api/client";
import type { SourceResponse } from "../types/api";

interface AddSourceModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (source: SourceResponse) => void;
}

const DEFAULT_PATTERNS =
  "node_modules, .venv, venv, .git, __pycache__, dist, build";

export const AddSourceModal: React.FC<AddSourceModalProps> = ({
  open,
  onClose,
  onCreated,
}) => {
  const [name, setName] = useState("");
  const [rootPath, setRootPath] = useState("");
  const [ignoreText, setIgnoreText] = useState(DEFAULT_PATTERNS);
  const [maxDepth, setMaxDepth] = useState("");
  const [maxSizeMb, setMaxSizeMb] = useState("");
  const [validationMsg, setValidationMsg] = useState<string | null>(null);
  const [validationOk, setValidationOk] = useState<boolean | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleValidate = async () => {
    setError(null);
    setValidationMsg(null);
    if (!rootPath.trim()) {
      setError("Enter a folder path first.");
      return;
    }
    try {
      const res = await apiClient.validateSource(rootPath.trim());
      setValidationOk(res.is_valid);
      setValidationMsg(res.message);
      if (res.is_valid && res.normalized_location) {
        setRootPath(res.normalized_location);
      }
    } catch (err) {
      setValidationOk(false);
      setError(err instanceof Error ? err.message : "Validation failed.");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !rootPath.trim()) {
      setError("Source name and folder path are required.");
      return;
    }

    const patterns = ignoreText
      .split(/[\n,]/)
      .map((p) => p.trim())
      .filter(Boolean);

    const parsedDepth = maxDepth.trim() ? Number(maxDepth) : null;
    const parsedSizeBytes = maxSizeMb.trim()
      ? Math.round(Number(maxSizeMb) * 1024 * 1024)
      : null;

    setSubmitting(true);
    try {
      const created = await apiClient.createSource({
        name: name.trim(),
        source_type: "local_folder",
        root_path: rootPath.trim(),
        ignore_patterns: patterns,
        max_depth: parsedDepth && parsedDepth > 0 ? parsedDepth : null,
        max_file_size_bytes:
          parsedSizeBytes && parsedSizeBytes > 0 ? parsedSizeBytes : null,
      });
      setName("");
      setRootPath("");
      setIgnoreText(DEFAULT_PATTERNS);
      setMaxDepth("");
      setMaxSizeMb("");
      setValidationMsg(null);
      setValidationOk(null);
      onCreated(created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create source.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Register Local Folder Source
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 text-sm font-medium"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Display Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Finance Archive"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Local Folder Path
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={rootPath}
                onChange={(e) => {
                  setRootPath(e.target.value);
                  setValidationOk(null);
                  setValidationMsg(null);
                }}
                placeholder="E:\Data\Documents"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={handleValidate}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Validate
              </button>
            </div>
            {validationMsg && (
              <p
                className={`text-xs mt-1.5 ${
                  validationOk ? "text-emerald-700" : "text-rose-700"
                }`}
              >
                {validationMsg}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ignore Patterns (comma or newline separated)
            </label>
            <textarea
              rows={2}
              value={ignoreText}
              onChange={(e) => setIgnoreText(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Max Folder Depth (optional)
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
                Max File Size in MB (optional)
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
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? "Saving…" : "Add Source"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};