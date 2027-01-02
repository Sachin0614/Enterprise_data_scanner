import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  ChevronDown,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { apiClient } from "./api/client";
import { installApiKeyFetchInterceptor } from "./api/phase4_5Client";
import { AddSourceModal } from "./components/AddSourceModal";
import { AnalyticsCharts } from "./components/AnalyticsCharts";
import { useAuth } from "./components/ApiKeyGate";
import { AssetMetadataDrawer } from "./components/AssetMetadataDrawer";
import { AssetsTable, type AssetFilterState } from "./components/AssetsTable";
import { ComplianceRiskView } from "./components/ComplianceRiskView";
import { ContentSearchView } from "./components/ContentSearchView";
import { DuplicatesPanel } from "./components/DuplicatesPanel";
import { JobsAndReportsView } from "./components/JobsAndReportsView";
import { NetworkIntegrationsView } from "./components/NetworkIntegrationsView";
import { RecoveryExecutionView } from "./components/RecoveryExecutionView";
import { RecoveryPanel } from "./components/RecoveryPanel";
import { ScanHistoryPanel } from "./components/ScanHistoryPanel";
import { NAV_SECTIONS, Sidebar, type NavTab } from "./components/Sidebar";
import { SourcesPanel } from "./components/SourcesPanel";
import { SummaryCards, type KpiActionKey } from "./components/SummaryCards";
import type {
  AssetInventorySummary,
  AssetSummaryResponse,
  DuplicateGroupResponse,
  RecoveryItemStatus,
  RecoveryManifestItemResponse,
  ScanErrorResponse,
  ScanRunResponse,
  SourceResponse,
} from "./types/api";

installApiKeyFetchInterceptor();

const PAGE_SIZE = 25;
const STORAGE_CHARTS_KEY = "eds_show_analytics_charts";

function detectEmbeddedMode(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get("embed") === "1") return true;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function roleButtonStyle(status: string, role: string): string {
  if (status === "locked") {
    return "bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100";
  }
  if (status === "error") {
    return "bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100";
  }
  if (status === "checking") {
    return "bg-slate-100 border-slate-200 text-slate-600";
  }
  switch (role.toLowerCase()) {
    case "analyst":
      return "bg-sky-50 border-sky-200 text-sky-800 hover:bg-sky-100";
    case "auditor":
      return "bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100";
    default:
      return "bg-blue-50 border-blue-200 text-blue-800 hover:bg-blue-100";
  }
}

function formatRoleLabel(roleName: string): string {
  if (!roleName) return "Admin";
  return roleName.charAt(0).toUpperCase() + roleName.slice(1).toLowerCase();
}

export const App: React.FC = () => {
  const isEmbedded = useMemo(() => detectEmbeddedMode(), []);
  const auth = useAuth();
  const canFetchData = auth.status === "open" || auth.status === "authenticated";

  const [activeTab, setActiveTab] = useState<NavTab>("inventory");
  const [selectedSourceId, setSelectedSourceId] = useState<string>("");
  const [refreshNonce, setRefreshNonce] = useState<number>(0);
  const [refreshing, setRefreshing] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [showCharts, setShowCharts] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_CHARTS_KEY);
      return saved === null ? true : saved === "1";
    } catch {
      return true;
    }
  });

  const [sources, setSources] = useState<SourceResponse[]>([]);
  const [summary, setSummary] = useState<AssetInventorySummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  const [assets, setAssets] = useState<AssetSummaryResponse[]>([]);
  const [assetsTotal, setAssetsTotal] = useState(0);
  const [assetsPage, setAssetsPage] = useState(1);
  const [assetsLoading, setAssetsLoading] = useState(false);
  const [assetFilters, setAssetFilters] = useState<AssetFilterState>({
    search: "",
    category: "",
    isSupported: "",
    discoveryStatus: "",
    triageStatus: "",
  });

  const [dupGroups, setDupGroups] = useState<DuplicateGroupResponse[]>([]);
  const [dupTotal, setDupTotal] = useState(0);
  const [dupPage, setDupPage] = useState(1);
  const [dupLoading, setDupLoading] = useState(false);

  const [recoveryItems, setRecoveryItems] = useState<
    RecoveryManifestItemResponse[]
  >([]);
  const [recoveryTotal, setRecoveryTotal] = useState(0);
  const [recoveryStatusFilter, setRecoveryStatusFilter] = useState("");
  const [recoveryLoading, setRecoveryLoading] = useState(false);

  const [scans, setScans] = useState<ScanRunResponse[]>([]);
  const [scanErrors, setScanErrors] = useState<ScanErrorResponse[]>([]);
  const [scansLoading, setScansLoading] = useState(false);
  const [scanningSourceId, setScanningSourceId] = useState<string | null>(null);

  const [banner, setBanner] = useState<{
    type: "info" | "error";
    text: string;
  } | null>(null);

  const sourceFilterParam = selectedSourceId || undefined;

  const badgeCounts = useMemo(
    () => ({
      sources: sources.length,
      flagged: summary?.flagged_assets ?? 0,
      duplicates: summary?.duplicate_groups ?? 0,
      recovery: recoveryTotal,
    }),
    [sources.length, summary, recoveryTotal]
  );

  const toggleCharts = () => {
    setShowCharts((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_CHARTS_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage write issues in restricted contexts
      }
      return next;
    });
  };

  const loadSourcesAndSummary = useCallback(async () => {
    if (!canFetchData) return;
    setSummaryLoading(true);
    try {
      const [srcList, sum] = await Promise.all([
        apiClient.listSources(),
        apiClient.getSummary(sourceFilterParam),
      ]);
      setSources(srcList);
      setSummary(sum);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load dashboard.",
      });
    } finally {
      setSummaryLoading(false);
    }
  }, [canFetchData, sourceFilterParam]);

  const loadAssets = useCallback(async () => {
    if (!canFetchData) return;
    setAssetsLoading(true);
    try {
      const res = await apiClient.listAssets({
        search: assetFilters.search || undefined,
        source_id: sourceFilterParam,
        category: assetFilters.category || undefined,
        is_supported:
          assetFilters.isSupported === ""
            ? undefined
            : assetFilters.isSupported === "true",
        discovery_status: assetFilters.discoveryStatus || undefined,
        triage_status: assetFilters.triageStatus || undefined,
        page: assetsPage,
        page_size: PAGE_SIZE,
      });
      setAssets(res.items);
      setAssetsTotal(res.total);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load assets.",
      });
    } finally {
      setAssetsLoading(false);
    }
  }, [canFetchData, assetFilters, assetsPage, sourceFilterParam]);

  const loadDuplicates = useCallback(async () => {
    if (!canFetchData) return;
    setDupLoading(true);
    try {
      const res = await apiClient.listDuplicateGroups(
        sourceFilterParam,
        dupPage,
        20
      );
      setDupGroups(res.items);
      setDupTotal(res.total);
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to load duplicate groups.",
      });
    } finally {
      setDupLoading(false);
    }
  }, [canFetchData, dupPage, sourceFilterParam]);

  const loadRecovery = useCallback(async () => {
    if (!canFetchData) return;
    setRecoveryLoading(true);
    try {
      const res = await apiClient.listRecoveryItems({
        source_id: sourceFilterParam,
        status: recoveryStatusFilter || undefined,
        page: 1,
        page_size: 100,
      });
      setRecoveryItems(res.items);
      setRecoveryTotal(res.total);
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to load recovery manifest.",
      });
    } finally {
      setRecoveryLoading(false);
    }
  }, [canFetchData, recoveryStatusFilter, sourceFilterParam]);

  const loadScans = useCallback(async () => {
    if (!canFetchData) return;
    setScansLoading(true);
    try {
      const [runList, errPage] = await Promise.all([
        apiClient.listScans(sourceFilterParam, 25),
        apiClient.listRecentErrors(sourceFilterParam, 1, 25),
      ]);
      setScans(runList);
      setScanErrors(errPage.items);
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error ? err.message : "Failed to load scan history.",
      });
    } finally {
      setScansLoading(false);
    }
  }, [canFetchData, sourceFilterParam]);

  const refreshAll = useCallback(async () => {
    if (!canFetchData) return;
    await Promise.all([
      loadSourcesAndSummary(),
      loadAssets(),
      loadDuplicates(),
      loadRecovery(),
      loadScans(),
    ]);
  }, [
    canFetchData,
    loadSourcesAndSummary,
    loadAssets,
    loadDuplicates,
    loadRecovery,
    loadScans,
  ]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      if (!canFetchData) {
        await auth.refreshAuth();
        return;
      }
      await refreshAll();
      setRefreshNonce((n) => n + 1);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadSourcesAndSummary();
  }, [loadSourcesAndSummary]);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  useEffect(() => {
    void loadScans();
  }, [loadScans]);

  useEffect(() => {
    if (activeTab === "duplicates") {
      void loadDuplicates();
    } else if (activeTab === "recovery") {
      void loadRecovery();
    }
  }, [activeTab, loadDuplicates, loadRecovery]);

  useEffect(() => {
    void loadRecovery();
  }, [loadRecovery]);

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    if (tab === "recovery") {
      void loadRecovery();
    }
  };

  const handleScopeChange = (nextSourceId: string) => {
    setSelectedSourceId(nextSourceId);
    setAssetsPage(1);
    setDupPage(1);
  };

  const handleKpiClick = (action: KpiActionKey) => {
    if (action === "duplicates") {
      handleSelectTab("duplicates");
      return;
    }
    if (action === "errors") {
      handleSelectTab("scans");
      return;
    }
    setActiveTab("inventory");
    setAssetsPage(1);
    if (action === "all") {
      setAssetFilters({
        search: "",
        category: "",
        isSupported: "",
        discoveryStatus: "",
        triageStatus: "",
      });
    } else if (action === "supported") {
      setAssetFilters((prev) => ({
        ...prev,
        isSupported: "true",
        triageStatus: "",
        discoveryStatus: "",
      }));
    } else if (action === "flagged") {
      setAssetFilters((prev) => ({
        ...prev,
        triageStatus: "flagged",
        discoveryStatus: "",
      }));
    } else if (action === "missing") {
      setAssetFilters((prev) => ({
        ...prev,
        discoveryStatus: "missing",
        triageStatus: "",
      }));
    }
  };

  const handleScanSource = async (sourceId: string) => {
    setScanningSourceId(sourceId);
    setBanner(null);
    try {
      const run = await apiClient.triggerScan(sourceId);
      setBanner({
        type: "info",
        text: `Scan finished (${run.status}): ${run.total_discovered.toLocaleString()} discovered, ${run.error_count} errors.`,
      });
      await refreshAll();
      setRefreshNonce((n) => n + 1);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Scan failed.",
      });
    } finally {
      setScanningSourceId(null);
    }
  };

  const handleDeleteSource = async (sourceId: string) => {
    setBanner(null);
    try {
      await apiClient.deleteSource(sourceId);
      if (selectedSourceId === sourceId) {
        setSelectedSourceId("");
      }
      setBanner({ type: "info", text: "Source deleted successfully." });
      await refreshAll();
      setRefreshNonce((n) => n + 1);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to delete source.",
      });
    }
  };

  const handleUpdateRecoveryStatus = async (
    itemId: string,
    status: RecoveryItemStatus
  ) => {
    try {
      await apiClient.updateRecoveryItem(itemId, { status });
      await loadRecovery();
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to update recovery item.",
      });
    }
  };

  const handleDeleteRecoveryItem = async (itemId: string) => {
    try {
      await apiClient.deleteRecoveryItem(itemId);
      await loadRecovery();
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to remove recovery item.",
      });
    }
  };

  const roleText =
    auth.status === "checking"
      ? "Checking..."
      : auth.status === "locked"
      ? "Locked"
      : auth.status === "error"
      ? "Offline"
      : formatRoleLabel(auth.role);

  return (
    <div className="h-screen overflow-hidden eds-canvas text-slate-900 flex">
      {!isEmbedded && (
        <Sidebar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          counts={badgeCounts}
        />
      )}

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="shrink-0 eds-glass-header z-20">
          <div className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <label
                htmlFor="eds-scope-select"
                className="text-[11px] font-bold uppercase tracking-wider text-slate-500"
              >
                Scope
              </label>
              <select
                id="eds-scope-select"
                value={selectedSourceId}
                onChange={(e) => handleScopeChange(e.target.value)}
                disabled={!canFetchData}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs bg-white font-semibold text-slate-800 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 disabled:opacity-60"
              >
                <option value="">All Sources ({sources.length})</option>
                {sources.map((src) => (
                  <option key={src.id} value={src.id}>
                    {src.name} ({src.asset_count.toLocaleString()})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => auth.openRoleModal()}
                title="Click to switch role or verify an API key"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition shadow-sm ${roleButtonStyle(
                  auth.status,
                  auth.role
                )}`}
              >
                {auth.status === "locked" ? (
                  <Lock className="w-3.5 h-3.5" />
                ) : auth.status === "error" ? (
                  <ShieldAlert className="w-3.5 h-3.5" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                <span>Role: {roleText}</span>
                {auth.status === "open" && (
                  <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700 border border-emerald-200">
                    Open
                  </span>
                )}
                {auth.status === "authenticated" && (
                  <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-700 border border-blue-200">
                    RBAC
                  </span>
                )}
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </button>

              {activeTab === "inventory" && (
                <button
                  type="button"
                  onClick={toggleCharts}
                  aria-pressed={showCharts}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition border ${
                    showCharts
                      ? "bg-blue-50 border-blue-200 text-blue-700"
                      : "eds-btn-surface text-slate-600"
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  Charts
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleManualRefresh()}
                className="eds-btn-surface inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
                />
                Refresh
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!canFetchData) {
                    auth.openRoleModal("admin");
                    return;
                  }
                  setAddModalOpen(true);
                }}
                className="eds-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Source
              </button>
            </div>
          </div>

          {isEmbedded && (
            <nav
              aria-label="Scanner sections"
              className="px-5 py-2.5 border-t border-slate-100/90 flex items-center gap-1.5 overflow-x-auto eds-no-scrollbar"
            >
              {NAV_SECTIONS.map((section, sIdx) => (
                <React.Fragment key={section.title}>
                  {sIdx > 0 && (
                    <span
                      className="w-px h-6 bg-slate-200 mx-1.5 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  {section.items.map((item) => {
                    const isActive = activeTab === item.id;
                    const badge = item.badgeKey ? badgeCounts[item.badgeKey] : 0;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={`${item.label} — ${item.subtitle}`}
                        onClick={() => handleSelectTab(item.id)}
                        className={`shrink-0 inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition whitespace-nowrap ${
                          isActive
                            ? "eds-btn-primary"
                            : "text-slate-700 hover:text-slate-950 hover:bg-slate-100/90"
                        }`}
                      >
                        <span className={isActive ? "text-white" : "text-slate-400"}>
                          {item.icon}
                        </span>
                        <span>{item.shortLabel}</span>
                        {badge > 0 && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-bold leading-none tabular-nums ${
                              isActive
                                ? "bg-white/25 text-white"
                                : "bg-slate-200/85 text-slate-700"
                            }`}
                          >
                            {badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </React.Fragment>
              ))}
            </nav>
          )}
        </header>

        <main className="flex-1 overflow-y-auto overscroll-contain px-5 py-5">
          <div className="space-y-5 max-w-[1440px] w-full mx-auto">
            {auth.status === "locked" && (
              <div className="eds-card-3d eds-fade-up rounded-2xl border-amber-200 bg-amber-50/90 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-200 text-amber-700 inline-flex items-center justify-center shrink-0">
                    <ShieldAlert className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900">
                      RBAC Enforced — Select a Role to Unlock
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      The workspace shell is open, but loading live data requires a
                      valid Admin, Analyst, or Auditor API key.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => auth.openRoleModal("admin")}
                  className="eds-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold shrink-0"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Select Role &amp; Enter Key
                </button>
              </div>
            )}

            {auth.status === "error" && (
              <div className="eds-fade-up rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm text-rose-800">
                <div className="flex items-center gap-2.5">
                  <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{auth.errorMsg}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void auth.refreshAuth()}
                  className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  Retry Connection
                </button>
              </div>
            )}

            {banner && (
              <div
                className={`eds-fade-up rounded-xl px-4 py-3 text-sm flex items-center justify-between border shadow-sm ${
                  banner.type === "error"
                    ? "bg-rose-50 border-rose-200 text-rose-800"
                    : "bg-blue-50 border-blue-200 text-blue-900"
                }`}
              >
                <span>{banner.text}</span>
                <button
                  type="button"
                  onClick={() => setBanner(null)}
                  className="text-xs font-semibold opacity-70 hover:opacity-100 ml-4"
                >
                  Dismiss
                </button>
              </div>
            )}

            <SummaryCards
              summary={summary}
              loading={summaryLoading}
              onCardClick={handleKpiClick}
            />

            {activeTab === "inventory" && showCharts && (
              <AnalyticsCharts
                summary={summary}
                sources={sources}
                scans={scans}
                selectedSourceId={selectedSourceId}
                loading={summaryLoading || scansLoading}
                onSelectSource={handleScopeChange}
                onOpenSources={() => handleSelectTab("sources")}
              />
            )}

            {activeTab === "inventory" && (
              <AssetsTable
                items={assets}
                total={assetsTotal}
                page={assetsPage}
                pageSize={PAGE_SIZE}
                loading={assetsLoading}
                filters={assetFilters}
                onFiltersChange={(next) => {
                  setAssetFilters(next);
                  setAssetsPage(1);
                }}
                onPageChange={setAssetsPage}
                onSelectAsset={setSelectedAssetId}
              />
            )}

            {activeTab === "sources" && (
              <SourcesPanel
                sources={sources}
                scanningSourceId={scanningSourceId}
                onAddSourceClick={() => {
                  if (!canFetchData) {
                    auth.openRoleModal("admin");
                    return;
                  }
                  setAddModalOpen(true);
                }}
                onScanSource={handleScanSource}
                onDeleteSource={handleDeleteSource}
                onSourceUpdated={() => {
                  setBanner({ type: "info", text: "Source rules updated." });
                  void loadSourcesAndSummary();
                }}
              />
            )}

            {activeTab === "duplicates" && (
              <DuplicatesPanel
                groups={dupGroups}
                total={dupTotal}
                page={dupPage}
                pageSize={20}
                loading={dupLoading}
                onPageChange={setDupPage}
                onSelectAsset={setSelectedAssetId}
              />
            )}

            {activeTab === "recovery" && (
              <div className="space-y-4">
                <div className="eds-card-3d flex flex-wrap items-center justify-between gap-2 rounded-xl border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs text-emerald-900">
                  <span>
                    Ready to dry-run or execute queued recovery items with
                    SHA-256 verification?
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab("recovery_execution")}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700 shadow-sm"
                  >
                    Open Execution &amp; Audit Engine
                  </button>
                </div>
                <RecoveryPanel
                  items={recoveryItems}
                  total={recoveryTotal}
                  loading={recoveryLoading}
                  sourceIdFilter={selectedSourceId}
                  statusFilter={recoveryStatusFilter}
                  onStatusFilterChange={setRecoveryStatusFilter}
                  onUpdateStatus={handleUpdateRecoveryStatus}
                  onDeleteItem={handleDeleteRecoveryItem}
                />
              </div>
            )}

            {activeTab === "scans" && (
              <ScanHistoryPanel
                scans={scans}
                errors={scanErrors}
                loading={scansLoading}
              />
            )}

            {activeTab === "content_search" && (
              <ContentSearchView
                key={`content-${refreshNonce}`}
                sources={sources}
              />
            )}

            {activeTab === "compliance_risk" && (
              <ComplianceRiskView
                key={`compliance-${refreshNonce}`}
                sources={sources}
                initialSourceId={selectedSourceId}
                onQuarantineQueued={() => {
                  void loadRecovery();
                  void loadSourcesAndSummary();
                }}
              />
            )}

            {activeTab === "recovery_execution" && (
              <RecoveryExecutionView
                key={`exec-${refreshNonce}`}
                sources={sources}
              />
            )}

            {activeTab === "jobs_reports" && (
              <JobsAndReportsView
                key={`jobs-${refreshNonce}`}
                sources={sources}
                initialSourceId={selectedSourceId}
                onJobCompleted={() => {
                  void refreshAll();
                }}
              />
            )}

            {activeTab === "network_integrations" && (
              <NetworkIntegrationsView
                key={`net-${refreshNonce}`}
                sources={sources}
                onSourceChanged={() => {
                  void refreshAll();
                  setRefreshNonce((n) => n + 1);
                }}
              />
            )}
          </div>
        </main>
      </div>

      <AddSourceModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onCreated={async (created) => {
          setBanner({
            type: "info",
            text: `Source "${created.name}" registered. Click Run Scan to index files.`,
          });
          await loadSourcesAndSummary();
          setRefreshNonce((n) => n + 1);
          setActiveTab("sources");
        }}
      />

      <AssetMetadataDrawer
        assetId={selectedAssetId}
        onClose={() => setSelectedAssetId(null)}
        onTriageUpdated={() => {
          void loadAssets();
          void loadSourcesAndSummary();
        }}
        onQueuedForRecovery={() => {
          void loadRecovery();
        }}
      />
    </div>
  );
};

export default App;