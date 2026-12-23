import React, { useEffect, useState } from "react";
import { apiClient } from "../api/client";
import type {
  AssetDetailResponse,
  RecoveryActionType,
  TriageStatus,
} from "../types/api";
import { formatBytes, formatDate } from "../utils/format";

interface AssetMetadataDrawerProps {
  assetId: string | null;
  onClose: () => void;
  onTriageUpdated: () => void;
  onQueuedForRecovery: () => void;
}

export const AssetMetadataDrawer: React.FC<AssetMetadataDrawerProps> = ({
  assetId,
  onClose,
  onTriageUpdated,
  onQueuedForRecovery,
}) => {
  const [asset, setAsset] = useState<AssetDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [triageStatus, setTriageStatus] = useState<TriageStatus>("healthy");
  const [triageReason, setTriageReason] = useState("");
  const [savingTriage, setSavingTriage] = useState(false);

  const [actionType, setActionType] = useState<RecoveryActionType>("copy");
  const [targetPath, setTargetPath] = useState("");
  const [notes, setNotes] = useState("");
  const [queueing, setQueueing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!assetId) {
      setAsset(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setFeedback(null);

    apiClient
      .getAssetDetail(assetId)
      .then((detail) => {
        if (cancelled) return;
        setAsset(detail);
        const validStatus = (
          ["healthy", "flagged", "quarantined", "corrupted"].includes(
            detail.triage_status
          )
            ? detail.triage_status
            : "healthy"
        ) as TriageStatus;
        setTriageStatus(validStatus);
        setTriageReason(detail.triage_reason ?? "");
        setTargetPath(`E:\\Recovery\\${detail.name}`);
        setNotes("");
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Failed to load asset details."
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [assetId]);

  if (!assetId) return null;

  const handleSaveTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asset) return;
    setSavingTriage(true);
    setFeedback(null);
    setError(null);
    try {
      const updated = await apiClient.updateAssetTriage(asset.id, {
        triage_status: triageStatus,
        triage_reason: triageReason.trim() || null,
      });
      setAsset(updated);
      setFeedback("Triage status updated.");
      onTriageUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update triage.");
    } finally {
      setSavingTriage(false);
    }
  };

  const handleAddToRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asset) return;
    if (!targetPath.trim()) {
      setError("Target path is required to queue a recovery action.");
      return;
    }
    setQueueing(true);
    setFeedback(null);
    setError(null);
    try {
      await apiClient.createRecoveryItem({
        source_id: asset.source_id,
        asset_id: asset.id,
        action_type: actionType,
        target_path: targetPath.trim(),
        notes: notes.trim() || null,
      });
      setFeedback("Added to Recovery Queue.");
      setNotes("");
      onQueuedForRecovery();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to queue recovery item."
      );
    } finally {
      setQueueing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
      <div className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Asset Inspector
            </h2>
            <p className="text-xs text-slate-500">
              Metadata, SHA-256 verification, triage &amp; recovery actions
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading && (
            <p className="text-sm text-slate-500">Loading asset metadata…</p>
          )}

          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          {feedback && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-sm text-emerald-700">
              {feedback}
            </div>
          )}

          {asset && (
            <>
              <div className="space-y-2">
                <h3 className="text-lg font-bold text-slate-900 break-words">
                  {asset.name}
                </h3>
                <p className="text-xs font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-2.5 break-all">
                  {asset.canonical_path}
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
                  <dt className="text-slate-500">Source</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5">
                    {asset.source_name}
                  </dd>
                </div>
                <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
                  <dt className="text-slate-500">Size</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5 font-mono">
                    {formatBytes(asset.size_bytes)}
                  </dd>
                </div>
                <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
                  <dt className="text-slate-500">Category / MIME</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5 break-all">
                    {asset.category} ({asset.mime_type})
                  </dd>
                </div>
                <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
                  <dt className="text-slate-500">Modified</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5">
                    {formatDate(asset.source_modified_at)}
                  </dd>
                </div>
                <div className="col-span-2 bg-slate-50 rounded-lg p-3 border border-slate-200">
                  <dt className="text-slate-500">Content SHA-256</dt>
                  <dd className="font-mono text-slate-800 mt-0.5 break-all">
                    {asset.content_sha256 ?? "Not hashed (0 bytes or over cap)"}
                  </dd>
                </div>
              </dl>

              <form
                onSubmit={handleSaveTriage}
                className="rounded-xl border border-slate-200 p-4 space-y-3"
              >
                <h4 className="text-sm font-semibold text-slate-900">
                  Triage Classification
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Status
                    </label>
                    <select
                      value={triageStatus}
                      onChange={(e) =>
                        setTriageStatus(e.target.value as TriageStatus)
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      <option value="healthy">Healthy</option>
                      <option value="flagged">Flagged</option>
                      <option value="corrupted">Corrupted</option>
                      <option value="quarantined">Quarantined</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Reason / Notes
                    </label>
                    <input
                      type="text"
                      value={triageReason}
                      onChange={(e) => setTriageReason(e.target.value)}
                      placeholder="Optional triage note"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingTriage}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
                >
                  {savingTriage ? "Updating…" : "Update Triage"}
                </button>
              </form>

              <form
                onSubmit={handleAddToRecovery}
                className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3"
              >
                <h4 className="text-sm font-semibold text-slate-900">
                  Add to Recovery Manifest
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Action
                    </label>
                    <select
                      value={actionType}
                      onChange={(e) =>
                        setActionType(e.target.value as RecoveryActionType)
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      <option value="copy">Copy</option>
                      <option value="quarantine">Quarantine</option>
                      <option value="restore">Restore</option>
                      <option value="verify">Verify</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Target Path
                    </label>
                    <input
                      type="text"
                      value={targetPath}
                      onChange={(e) => setTargetPath(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono bg-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Notes (optional)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Reason for recovery or quarantine"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={queueing}
                  className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
                >
                  {queueing ? "Adding…" : "+ Queue Recovery Action"}
                </button>
              </form>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  Raw Metadata JSON
                </h4>
                <pre className="text-xs font-mono bg-slate-900 text-slate-100 rounded-xl p-4 overflow-x-auto">
                  {JSON.stringify(asset.metadata_json, null, 2)}
                </pre>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};