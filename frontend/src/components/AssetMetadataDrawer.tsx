import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Info,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { ApiError, apiClient } from "../api/client";
import type { AssetDetailResponse } from "../types/api";
import {
  formatBytes,
  formatDateTime,
  getCategoryBadgeClass,
  getStatusBadgeClass,
} from "../utils/format";

interface AssetMetadataDrawerProps {
  assetId: string | null;
  onClose: () => void;
}

export function AssetMetadataDrawer({
  assetId,
  onClose,
}: AssetMetadataDrawerProps) {
  const [detail, setDetail] = useState<AssetDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    if (!assetId) {
      setDetail(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    apiClient
      .getAssetDetail(assetId)
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof ApiError ? err.message : "Failed to load asset detail."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [assetId]);

  useEffect(() => {
    if (!assetId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [assetId, onClose]);

  if (!assetId) return null;

  const handleCopy = async (field: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1500);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  const signatureMatch =
    detail && typeof detail.metadata_json.signature_match === "boolean"
      ? detail.metadata_json.signature_match
      : null;

  const classificationReason =
    detail && typeof detail.metadata_json.classification_reason === "string"
      ? detail.metadata_json.classification_reason
      : null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="fixed inset-0" onClick={onClose} />
      <div className="relative z-10 flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div className="min-w-0 pr-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">
              Asset Metadata Inspector
            </p>
            <h2 className="mt-0.5 truncate text-base font-semibold text-slate-900">
              {detail?.name ?? "Loading asset..."}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-500">
              <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
              <p className="mt-2 text-sm">Loading metadata...</p>
            </div>
          ) : error ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
              {error}
            </div>
          ) : detail ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-medium capitalize ${getCategoryBadgeClass(
                    detail.category
                  )}`}
                >
                  {detail.category}
                  {detail.extension ? ` (${detail.extension})` : ""}
                </span>
                <span
                  className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-medium ${
                    detail.is_supported
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-slate-200 bg-slate-100 text-slate-600"
                  }`}
                >
                  {detail.is_supported ? "Supported" : "Unsupported"}
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium capitalize ${getStatusBadgeClass(
                    detail.discovery_status
                  )}`}
                >
                  {detail.discovery_status}
                </span>
              </div>

              {signatureMatch !== null && (
                <div
                  className={`flex items-start gap-3 rounded-lg border p-3.5 text-xs ${
                    signatureMatch
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-amber-200 bg-amber-50 text-amber-900"
                  }`}
                >
                  {signatureMatch ? (
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  )}
                  <div>
                    <p className="font-semibold">
                      {signatureMatch
                        ? "Magic-Byte Signature Verified"
                        : "Signature Mismatch Detected"}
                    </p>
                    <p className="mt-0.5 opacity-90">
                      {signatureMatch
                        ? "File header bytes match the expected binary signature for this extension."
                        : "File extension does not match its header magic bytes (possibly renamed, empty, or corrupted)."}
                    </p>
                  </div>
                </div>
              )}

              {classificationReason && (
                <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                  <div>
                    <span className="font-semibold text-slate-900">
                      Classification Note:{" "}
                    </span>
                    {classificationReason}
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Location & Identity
                </h3>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium uppercase text-slate-500">
                      Canonical Path
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy("path", detail.canonical_path)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                    >
                      {copiedField === "path" ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> Copy
                        </>
                      )}
                    </button>
                  </div>
                  <p className="mt-1 break-all font-mono text-xs text-slate-800">
                    {detail.canonical_path}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium uppercase text-slate-500">
                      SHA-256 Metadata Fingerprint
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy("fp", detail.fingerprint)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                    >
                      {copiedField === "fp" ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> Copy
                        </>
                      )}
                    </button>
                  </div>
                  <p className="mt-1 break-all font-mono text-xs text-slate-700">
                    {detail.fingerprint}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  File Properties
                </h3>
                <dl className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-white p-4 text-xs">
                  <div>
                    <dt className="text-slate-500">Source</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {detail.source_name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Asset Type</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {detail.asset_type}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Size</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {formatBytes(detail.size_bytes)} (
                      {detail.size_bytes.toLocaleString("en-IN")} B)
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">MIME Type</dt>
                    <dd className="mt-0.5 break-all font-medium text-slate-900">
                      {detail.mime_type}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Source Created</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {formatDateTime(detail.source_created_at)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Source Modified</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {formatDateTime(detail.source_modified_at)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">First Discovered</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {formatDateTime(detail.discovered_at)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Last Updated</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {formatDateTime(detail.updated_at)}
                    </dd>
                  </div>
                </dl>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Raw Metadata JSON
                </h3>
                <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-900 p-4 font-mono text-xs text-slate-100">
                  {JSON.stringify(detail.metadata_json, null, 2)}
                </pre>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}