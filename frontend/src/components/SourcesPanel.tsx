import { useState, type FormEvent } from "react";
import {
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  FolderPlus,
  Loader2,
  Play,
  RefreshCw,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { ApiError, apiClient } from "../api/client";
import type { SourceResponse, SourceValidationResponse } from "../types/api";
import { formatDateTime, getStatusBadgeClass } from "../utils/format";

interface SourcesPanelProps {
  sources: SourceResponse[];
  loading: boolean;
  scanningSourceId: string | null;
  onRefresh: () => void;
  onSourceCreated: (source: SourceResponse) => void;
  onTriggerScan: (source: SourceResponse) => void;
  onDeleteSource: (source: SourceResponse) => void;
  onViewSourceAssets: (sourceId: string) => void;
}

export function SourcesPanel({
  sources,
  loading,
  scanningSourceId,
  onRefresh,
  onSourceCreated,
  onTriggerScan,
  onDeleteSource,
  onViewSourceAssets,
}: SourcesPanelProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [rootPath, setRootPath] = useState("");
  const [validating, setValidating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [validation, setValidation] = useState<SourceValidationResponse | null>(
    null
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const resetModal = () => {
    setName("");
    setRootPath("");
    setValidation(null);
    setFormError(null);
    setModalOpen(false);
  };

  const handleValidate = async () => {
    if (!rootPath.trim()) {
      setFormError("Please enter a local Windows folder path first.");
      return;
    }
    setValidating(true);
    setFormError(null);
    setValidation(null);
    try {
      const res = await apiClient.validateSource({
        source_type: "local_folder",
        root_path: rootPath.trim(),
      });
      setValidation(res);
    } catch (err: unknown) {
      setFormError(
        err instanceof ApiError ? err.message : "Path validation failed."
      );
    } finally {
      setValidating(false);
    }
  };

  const handleCreate = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!name.trim() || !rootPath.trim()) {
      setFormError("Both source name and folder path are required.");
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const created = await apiClient.createSource({
        name: name.trim(),
        source_type: "local_folder",
        root_path: rootPath.trim(),
      });
      onSourceCreated(created);
      resetModal();
    } catch (err: unknown) {
      setFormError(
        err instanceof ApiError ? err.message : "Failed to register folder."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Local Folder Sources
          </h2>
          <p className="text-xs text-slate-500">
            Read-only folder connectors. Scanning never modifies, moves, or
            deletes your files on disk.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            <FolderPlus className="h-4 w-4" />
            Add Local Folder
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {loading && sources.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            Loading registered sources...
          </div>
        ) : sources.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <div className="rounded-full bg-blue-50 p-3.5 text-blue-600">
              <FolderOpen className="h-6 w-6" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-slate-900">
              No local folders registered yet
            </h3>
            <p className="mt-1 max-w-sm text-xs text-slate-500">
              Add a local Windows directory to validate permissions and run your
              first read-only asset discovery scan.
            </p>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <FolderPlus className="h-4 w-4" />
              Register First Folder
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {sources.map((src) => {
              const isScanning = scanningSourceId === src.id;
              const isConfirming = confirmDeleteId === src.id;
              return (
                <div
                  key={src.id}
                  className="flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-sm font-semibold text-slate-900">
                        {src.name}
                      </h3>
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${getStatusBadgeClass(
                          src.status
                        )}`}
                      >
                        {src.status}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {src.asset_count.toLocaleString("en-IN")} assets
                      </span>
                    </div>
                    <p className="mt-1 break-all font-mono text-xs text-slate-600">
                      {src.normalized_location}
                    </p>
                    <p className="mt-1.5 text-xs text-slate-500">
                      Last scanned:{" "}
                      <span className="font-medium text-slate-700">
                        {formatDateTime(src.last_scanned_at)}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={scanningSourceId !== null}
                      onClick={() => onTriggerScan(src)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isScanning ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Scanning...
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          Scan Now
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onViewSourceAssets(src.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      View Assets
                    </button>

                    {isConfirming ? (
                      <div className="flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5">
                        <span className="text-xs font-medium text-rose-700">
                          Remove from catalog?
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteSource(src);
                          }}
                          className="rounded bg-rose-600 px-2 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded px-2 py-1 text-xs font-medium text-slate-600 hover:bg-white"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isScanning}
                        onClick={() => setConfirmDeleteId(src.id)}
                        title="Remove source from catalog (files on disk remain untouched)"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-rose-600 hover:border-rose-300 hover:bg-rose-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Register Local Folder
                </h3>
                <p className="text-xs text-slate-500">
                  Validate readability before saving this directory as a source.
                </p>
              </div>
              <button
                type="button"
                onClick={resetModal}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4 p-5">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Source Display Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Finance Q4 Reports"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Local Windows Folder Path
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="text"
                    value={rootPath}
                    onChange={(e) => {
                      setRootPath(e.target.value);
                      setValidation(null);
                    }}
                    placeholder="e.g., E:\enterprise-data-scanner\backend\tests"
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <button
                    type="button"
                    disabled={validating}
                    onClick={handleValidate}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                  >
                    {validating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : null}
                    Validate Path
                  </button>
                </div>
              </div>

              {validation && (
                <div
                  className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs ${
                    validation.is_valid
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-rose-200 bg-rose-50 text-rose-800"
                  }`}
                >
                  {validation.is_valid ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold">{validation.message}</p>
                    {validation.normalized_location && (
                      <p className="mt-0.5 break-all font-mono text-[11px] opacity-85">
                        {validation.normalized_location}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={resetModal}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Registering...
                    </>
                  ) : (
                    "Register Folder"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}