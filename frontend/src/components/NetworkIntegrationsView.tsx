import React, { useCallback, useEffect, useState } from "react";
import { getBackendOrigin } from "../api/phase4_5Client";
import {
  createWebhookEndpoint,
  deleteWebhookEndpoint,
  fetchSourceConnectivity,
  fetchSystemReadiness,
  fetchWebhookEndpoints,
  probeNetworkShare,
  probeRegisteredSource,
  registerNetworkSource,
  testWebhookEndpoint,
  updateWebhookEndpoint,
} from "../api/phase6Client";
import type {
  NetworkProbeResponse,
  NetworkSourceResponse,
  SystemReadinessResponse,
  WebhookDispatchResult,
  WebhookEndpointResponse,
  WebhookEventType,
} from "../types/phase6";

interface SourceItem {
  id: string;
  name: string;
  source_type?: string;
  normalized_location?: string;
  status?: string;
}

interface NetworkIntegrationsViewProps {
  sources: SourceItem[];
  onSourceChanged?: () => void;
}

const SELECTABLE_EVENTS: Array<{ id: WebhookEventType; label: string }> = [
  { id: "scan_completed", label: "Scan Completed" },
  { id: "pii_high_risk", label: "PII High/Critical Risk" },
  { id: "recovery_completed", label: "Recovery Completed" },
  { id: "network_probe_failed", label: "Network Probe Failed" },
];

function probeBadgeClass(status: string | null | undefined): string {
  switch (status) {
    case "reachable":
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "permission_denied":
      return "bg-amber-100 text-amber-800 border-amber-200";
    case "timeout":
    case "unreachable":
    case "invalid_path":
      return "bg-rose-100 text-rose-800 border-rose-200";
    default:
      return "bg-slate-100 text-slate-600 border-slate-200";
  }
}

export const NetworkIntegrationsView: React.FC<NetworkIntegrationsViewProps> = ({
  sources,
  onSourceChanged,
}) => {
  const [readiness, setReadiness] = useState<SystemReadinessResponse | null>(
    null
  );
  const [webhooks, setWebhooks] = useState<WebhookEndpointResponse[]>([]);
  const [connectivitySources, setConnectivitySources] = useState<
    NetworkSourceResponse[]
  >([]);

  // Network share probe & registration state
  const [shareName, setShareName] = useState("");
  const [shareLocation, setShareLocation] = useState("");
  const [probeTimeout, setProbeTimeout] = useState(5);
  const [verifyBeforeRegister, setVerifyBeforeRegister] = useState(true);
  const [probing, setProbing] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [probeResult, setProbeResult] = useState<NetworkProbeResponse | null>(
    null
  );

  // Per-source live probe state
  const [probingSourceId, setProbingSourceId] = useState<string | null>(null);

  // Webhook creation state
  const [whName, setWhName] = useState("");
  const [whUrl, setWhUrl] = useState("");
  const [whSecretHeader, setWhSecretHeader] = useState("X-EDS-Token");
  const [whSecretToken, setWhSecretToken] = useState("");
  const [whTimeout, setWhTimeout] = useState(5);
  const [whEvents, setWhEvents] = useState<WebhookEventType[]>([
    "scan_completed",
    "pii_high_risk",
    "recovery_completed",
  ]);
  const [testingWebhookId, setTestingWebhookId] = useState<string | null>(null);
  const [lastPingResult, setLastPingResult] =
    useState<WebhookDispatchResult | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const backendOrigin = getBackendOrigin();
  const docsHref = `${backendOrigin}/docs`;
  const openapiHref = `${backendOrigin}/openapi.json`;

  const loadIntegrationData = useCallback(async () => {
    try {
      const [rData, wData, connData] = await Promise.all([
        fetchSystemReadiness(),
        fetchWebhookEndpoints(),
        fetchSourceConnectivity(),
      ]);
      setReadiness(rData);
      setWebhooks(wData);
      setConnectivitySources(connData);
      setError(null);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load system readiness and integrations."
      );
    }
  }, []);

  useEffect(() => {
    void loadIntegrationData();
  }, [loadIntegrationData, sources.length]);

  const handleTestProbe = async () => {
    if (!shareLocation.trim()) {
      setError("Enter a UNC path (\\\\server\\share) or mounted folder path.");
      return;
    }
    setProbing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await probeNetworkShare({
        location: shareLocation.trim(),
        timeout_seconds: probeTimeout,
        max_retries: 1,
        sample_limit: 5,
      });
      setProbeResult(res);
      if (res.reachable && res.readable) {
        setNotice(
          `Share reachable (${res.latency_ms} ms): ${res.normalized_location}`
        );
      } else {
        setError(res.error_message || `Probe status: ${res.status}`);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Network probe failed.");
    } finally {
      setProbing(false);
    }
  };

  const handleRegisterNetworkSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shareName.trim() || !shareLocation.trim()) {
      setError("Source name and network location are required.");
      return;
    }
    setRegistering(true);
    setError(null);
    setNotice(null);
    try {
      const created = await registerNetworkSource({
        name: shareName.trim(),
        location: shareLocation.trim(),
        probe_timeout_seconds: probeTimeout,
        verify_connectivity: verifyBeforeRegister,
      });
      setShareName("");
      setShareLocation("");
      if (created.probe) {
        setProbeResult(created.probe);
      }
      setNotice(
        `Registered network share "${created.name}" (${created.normalized_location}). Open Sources & Rules to run a discovery scan.`
      );
      onSourceChanged?.();
      await loadIntegrationData();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to register network share."
      );
    } finally {
      setRegistering(false);
    }
  };

  const handleProbeExistingSource = async (sourceId: string) => {
    setProbingSourceId(sourceId);
    setError(null);
    setNotice(null);
    try {
      const res = await probeRegisteredSource(sourceId, probeTimeout);
      setNotice(
        `Probed "${res.name}": ${res.last_probe_status ?? "unknown"} (${
          res.last_probe_latency_ms ?? 0
        } ms)`
      );
      await loadIntegrationData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Source probe failed.");
    } finally {
      setProbingSourceId(null);
    }
  };

  const toggleWebhookEvent = (ev: WebhookEventType) => {
    setWhEvents((prev) =>
      prev.includes(ev) ? prev.filter((item) => item !== ev) : [...prev, ev]
    );
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whName.trim() || !whUrl.trim()) {
      setError("Webhook name and target URL are required.");
      return;
    }
    if (whEvents.length === 0) {
      setError("Select at least one webhook event.");
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await createWebhookEndpoint({
        name: whName.trim(),
        target_url: whUrl.trim(),
        events: whEvents,
        secret_header: whSecretHeader.trim() || "X-EDS-Token",
        secret_token: whSecretToken.trim() || null,
        timeout_seconds: whTimeout,
        is_active: true,
      });
      setWhName("");
      setWhUrl("");
      setWhSecretToken("");
      setNotice("Webhook endpoint registered.");
      await loadIntegrationData();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to create webhook."
      );
    }
  };

  const handleToggleWebhook = async (ep: WebhookEndpointResponse) => {
    try {
      await updateWebhookEndpoint(ep.id, { is_active: !ep.is_active });
      await loadIntegrationData();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to toggle webhook."
      );
    }
  };

  const handleTestWebhook = async (webhookId: string) => {
    setTestingWebhookId(webhookId);
    setError(null);
    setNotice(null);
    try {
      const res = await testWebhookEndpoint(webhookId);
      setLastPingResult(res);
      if (res.delivered) {
        setNotice(
          `Webhook "${res.endpoint_name}" delivered (HTTP ${res.status_code}, ${res.latency_ms} ms).`
        );
      } else {
        setError(
          `Webhook "${res.endpoint_name}" failed: ${
            res.error_message || "No response"
          }`
        );
      }
      await loadIntegrationData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Webhook test failed.");
    } finally {
      setTestingWebhookId(null);
    }
  };

  const handleDeleteWebhook = async (webhookId: string) => {
    try {
      await deleteWebhookEndpoint(webhookId);
      setNotice("Webhook endpoint deleted.");
      await loadIntegrationData();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to delete webhook."
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* System & Integration Readiness Banner */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Network Folder Scanning &amp; Integration Readiness
            </h2>
            <p className="text-sm text-slate-500">
              Probe and register SMB/UNC or mounted network shares with timeout
              guards, configure outbound SIEM/Slack webhooks, and inspect
              deployment readiness.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={docsHref}
              target="_blank"
              rel="noreferrer"
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Swagger API Docs
            </a>
            <a
              href={openapiHref}
              target="_blank"
              rel="noreferrer"
              className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Export OpenAPI JSON
            </a>
          </div>
        </div>

        {readiness && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] uppercase text-slate-500">
                System Status
              </div>
              <div className="mt-1 flex items-center gap-2">
                <span
                  className={`rounded px-2 py-0.5 text-xs font-bold uppercase ${
                    readiness.status === "ready"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-rose-100 text-rose-800"
                  }`}
                >
                  {readiness.status}
                </span>
                <span className="text-xs text-slate-500">
                  v{readiness.app_version}
                </span>
              </div>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] uppercase text-slate-500">
                Database Health
              </div>
              <div className="mt-1">
                <span
                  className={`rounded px-2 py-0.5 text-xs font-semibold ${
                    readiness.database_ok
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-rose-100 text-rose-800"
                  }`}
                >
                  {readiness.database_ok ? "Healthy · Synced" : "Degraded"}
                </span>
              </div>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] uppercase text-slate-500">
                Network Shares
              </div>
              <div className="mt-1 text-base font-bold text-slate-900">
                {readiness.network_sources}{" "}
                <span className="text-xs font-normal text-slate-500">
                  / {readiness.total_sources} total
                </span>
              </div>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] uppercase text-slate-500">
                Active Webhooks
              </div>
              <div className="mt-1 text-base font-bold text-slate-900">
                {readiness.active_webhooks}
              </div>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] uppercase text-slate-500">
                RBAC Guard
              </div>
              <div className="mt-1 text-xs font-semibold text-slate-800">
                {readiness.rbac_enabled ? "ENFORCED" : "OPEN DEV MODE"}
              </div>
            </div>
          </div>
        )}

        {notice && (
          <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-800">
            {notice}
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-md border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}
      </div>

      {/* Network Folder Probe & Registration */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleRegisterNetworkSource}
          className="space-y-3 rounded-lg border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5"
        >
          <h3 className="text-sm font-semibold text-slate-900">
            Probe &amp; Register Network Share (SMB / UNC / Mounted)
          </h3>
          <input
            type="text"
            value={shareName}
            onChange={(e) => setShareName(e.target.value)}
            placeholder="Share Name (e.g. Finance NAS Share)"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={shareLocation}
            onChange={(e) => setShareLocation(e.target.value)}
            placeholder="\\fileserver\finance  or  smb://host/share  or  Z:\Shared"
            className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <span>Probe Timeout (s):</span>
              <input
                type="number"
                min={1}
                max={30}
                value={probeTimeout}
                onChange={(e) => setProbeTimeout(Number(e.target.value) || 5)}
                className="w-16 rounded border border-slate-300 px-2 py-1 text-xs"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={verifyBeforeRegister}
                onChange={(e) => setVerifyBeforeRegister(e.target.checked)}
                className="rounded border-slate-300"
              />
              Verify before registering
            </label>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleTestProbe()}
              disabled={probing}
              className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              {probing ? "Probing..." : "Pre-Flight Probe"}
            </button>
            <button
              type="submit"
              disabled={registering}
              className="flex-1 rounded-md bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {registering ? "Registering..." : "Register Network Share"}
            </button>
          </div>

          {probeResult && (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">
                  Last Probe Result
                </span>
                <span
                  className={`rounded border px-2 py-0.5 font-semibold uppercase ${probeBadgeClass(
                    probeResult.status
                  )}`}
                >
                  {probeResult.status}
                </span>
              </div>
              <div className="font-mono text-[11px] text-slate-700 break-all">
                {probeResult.normalized_location}
              </div>
              <div className="text-slate-600">
                Latency: <strong>{probeResult.latency_ms} ms</strong> &middot;
                Attempts: {probeResult.attempts} &middot; UNC:{" "}
                {probeResult.is_unc_path ? "Yes" : "No"}
              </div>
              {probeResult.sample_entries.length > 0 && (
                <div className="text-slate-600">
                  Sample entries:{" "}
                  <span className="font-mono text-[11px]">
                    {probeResult.sample_entries.join(", ")}
                  </span>
                </div>
              )}
              {probeResult.error_message && (
                <div className="text-rose-700">{probeResult.error_message}</div>
              )}
            </div>
          )}
        </form>

        {/* Source Reachability Matrix (Persisted from DB) */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
          <h3 className="mb-3 text-sm font-semibold text-slate-900">
            Registered Sources Connectivity Check ({connectivitySources.length})
          </h3>
          {connectivitySources.length === 0 ? (
            <p className="text-sm text-slate-500">
              No sources registered yet. Register a local folder or network
              share to verify connectivity.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Source</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Probe Status</th>
                    <th className="px-3 py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {connectivitySources.map((src) => (
                    <tr key={src.id}>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900">
                          {src.name}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 truncate max-w-xs">
                          {src.normalized_location}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                            src.source_type === "network_share"
                              ? "bg-indigo-100 text-indigo-800"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {src.source_type}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        {src.last_probe_status ? (
                          <div className="space-y-0.5">
                            <span
                              className={`inline-block rounded border px-2 py-0.5 font-semibold uppercase ${probeBadgeClass(
                                src.last_probe_status
                              )}`}
                            >
                              {src.last_probe_status} (
                              {src.last_probe_latency_ms ?? 0}ms)
                            </span>
                            {src.last_probed_at && (
                              <div className="text-[10px] text-slate-400">
                                {new Date(src.last_probed_at).toLocaleString()}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">Not probed</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() => void handleProbeExistingSource(src.id)}
                          disabled={probingSourceId === src.id}
                          className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          {probingSourceId === src.id
                            ? "Probing..."
                            : "Probe Now"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Webhook Integrations */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleCreateWebhook}
          className="space-y-3 rounded-lg border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5"
        >
          <h3 className="text-sm font-semibold text-slate-900">
            Add Outbound Webhook (SIEM / Slack / Teams)
          </h3>
          <input
            type="text"
            value={whName}
            onChange={(e) => setWhName(e.target.value)}
            placeholder="Webhook Name (e.g. SOC SIEM Alerting)"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="url"
            value={whUrl}
            onChange={(e) => setWhUrl(e.target.value)}
            placeholder="[https://siem.example.com/webhooks/scanner](https://siem.example.com/webhooks/scanner)"
            className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={whSecretHeader}
              onChange={(e) => setWhSecretHeader(e.target.value)}
              placeholder="Auth Header Name"
              className="rounded-md border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="password"
              value={whSecretToken}
              onChange={(e) => setWhSecretToken(e.target.value)}
              placeholder="Secret Token (optional)"
              className="rounded-md border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-slate-600">
              Subscribed Events:
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {SELECTABLE_EVENTS.map((ev) => (
                <label
                  key={ev.id}
                  className="flex items-center gap-1.5 text-xs text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={whEvents.includes(ev.id)}
                    onChange={() => toggleWebhookEvent(ev.id)}
                    className="rounded border-slate-300"
                  />
                  {ev.label}
                </label>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <span>Timeout (s):</span>
              <input
                type="number"
                min={1}
                max={30}
                value={whTimeout}
                onChange={(e) => setWhTimeout(Number(e.target.value) || 5)}
                className="w-16 rounded border border-slate-300 px-2 py-1 text-xs"
              />
            </label>
            <button
              type="submit"
              className="rounded-md bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Add Webhook
            </button>
          </div>
        </form>

        <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
          <h3 className="mb-3 text-sm font-semibold text-slate-900">
            Configured Webhooks ({webhooks.length})
          </h3>

          {lastPingResult && (
            <div
              className={`mb-3 rounded-md border px-3 py-2 text-xs ${
                lastPingResult.delivered
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              Last ping to <strong>{lastPingResult.endpoint_name}</strong>:{" "}
              {lastPingResult.delivered
                ? `HTTP ${lastPingResult.status_code} (${lastPingResult.latency_ms} ms)`
                : lastPingResult.error_message}
            </div>
          )}

          {webhooks.length === 0 ? (
            <p className="text-sm text-slate-500">
              No outbound webhooks configured yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {webhooks.map((ep) => (
                <div
                  key={ep.id}
                  className="flex flex-wrap items-start justify-between gap-3 py-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        {ep.name}
                      </span>
                      {ep.has_secret_token && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          Auth Header
                        </span>
                      )}
                      {ep.last_status_code !== null && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            ep.last_status_code >= 200 &&
                            ep.last_status_code < 300
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          HTTP {ep.last_status_code}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-slate-600 break-all">
                      {ep.target_url}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Events: {ep.events.join(", ")}
                    </div>
                    {ep.last_error && (
                      <div className="text-[11px] text-rose-600">
                        Last error: {ep.last_error}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleTestWebhook(ep.id)}
                      disabled={testingWebhookId === ep.id}
                      className="rounded border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                    >
                      {testingWebhookId === ep.id ? "Pinging..." : "Test Ping"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleWebhook(ep)}
                      className={`rounded px-2 py-1 font-medium ${
                        ep.is_active
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {ep.is_active ? "Active" : "Paused"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteWebhook(ep.id)}
                      className="rounded border border-rose-200 px-2 py-1 text-rose-700 hover:bg-rose-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default NetworkIntegrationsView;