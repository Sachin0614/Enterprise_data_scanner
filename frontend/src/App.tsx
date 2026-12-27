import React, { useCallback, useEffect, useState } from "react";
import { apiClient } from "./api/client";
import { installApiKeyFetchInterceptor } from "./api/phase4_5Client";
import { AddSourceModal } from "./components/AddSourceModal";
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
import { Sidebar, type NavTab } from "./components/Sidebar";
import { SourcesPanel } from "./components/SourcesPanel";
import { SummaryCards } from "./components/SummaryCards";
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

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>("inventory");
  const [selectedSourceId, setSelectedSourceId] = useState<string>("");
  const [refreshNonce, setRefreshNonce] = useState<number>(0);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);

  const [sources, setSources] = useState<SourceResponse[]>([]);
  const [summary, setSummary] = useState<AssetInventorySummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  // Inventory state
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

  // Duplicates state
  const [dupGroups, setDupGroups] = useState<DuplicateGroupResponse[]>([]);
  const [dupTotal, setDupTotal] = useState(0);
  const [dupPage, setDupPage] = useState(1);
  const [dupLoading, setDupLoading] = useState(false);

  // Recovery manifest state
  const [recoveryItems, setRecoveryItems] = useState<
    RecoveryManifestItemResponse[]
  >([]);
  const [recoveryTotal, setRecoveryTotal] = useState(0);
  const [recoveryStatusFilter, setRecoveryStatusFilter] = useState("");
  const [recoveryLoading, setRecoveryLoading] = useState(false);

  // Scans state
  const [scans, setScans] = useState<ScanRunResponse[]>([]);
  const [scanErrors, setScanErrors] = useState<ScanErrorResponse[]>([]);
  const [scansLoading, setScansLoading] = useState(false);
  const [scanningSourceId, setScanningSourceId] = useState<string | null>(null);

  const [banner, setBanner] = useState<{
    type: "info" | "error";
    text: string;
  } | null>(null);

  const sourceFilterParam = selectedSourceId || undefined;

  const loadSourcesAndSummary = useCallback(async () => {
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
  }, [sourceFilterParam]);

  const loadAssets = useCallback(async () => {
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
  }, [assetFilters, assetsPage, sourceFilterParam]);

  const loadDuplicates = useCallback(async () => {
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
  }, [dupPage, sourceFilterParam]);

  const loadRecovery = useCallback(async () => {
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
  }, [recoveryStatusFilter, sourceFilterParam]);

  const loadScans = useCallback(async () => {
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
  }, [sourceFilterParam]);

  const refreshAll = useCallback(async () => {
    await Promise.all([
      loadSourcesAndSummary(),
      loadAssets(),
      loadDuplicates(),
      loadRecovery(),
      loadScans(),
    ]);
  }, [
    loadSourcesAndSummary,
    loadAssets,
    loadDuplicates,
    loadRecovery,
    loadScans,
  ]);

  const handleManualRefresh = async () => {
    await refreshAll();
    setRefreshNonce((n) => n + 1);
  };

  useEffect(() => {
    loadSourcesAndSummary();
  }, [loadSourcesAndSummary]);

  useEffect(() => {
    loadAssets();
  }, [loadAssets]);

  useEffect(() => {
    if (activeTab === "duplicates") {
      loadDuplicates();
    } else if (activeTab === "recovery") {
      loadRecovery();
    } else if (activeTab === "scans") {
      loadScans();
    }
  }, [activeTab, loadDuplicates, loadRecovery, loadScans]);

  useEffect(() => {
    loadRecovery();
  }, [loadRecovery]);

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    if (tab === "recovery") {
      void loadRecovery();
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

  return (
    <div className="h-screen overflow-hidden bg-slate-100 text-slate-900 flex">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        counts={{
          sources: sources.length,
          flagged: summary?.flagged_assets ?? 0,
          duplicates: summary?.duplicate_groups ?? 0,
          recovery: recoveryTotal,
        }}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="shrink-0 bg-white border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Scope
            </label>
            <select
              value={selectedSourceId}
              onChange={(e) => {
                setSelectedSourceId(e.target.value);
                setAssetsPage(1);
                setDupPage(1);
              }}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white font-medium"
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
              onClick={() => void handleManualRefresh()}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
            >
              + Add Source
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto overscroll-contain p-6">
          <div className="space-y-6 max-w-7xl w-full mx-auto">
            {banner && (
              <div
                className={`rounded-xl px-4 py-3 text-sm flex items-center justify-between border ${
                  banner.type === "error"
                    ? "bg-rose-50 border-rose-200 text-rose-800"
                    : "bg-indigo-50 border-indigo-200 text-indigo-900"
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

            <SummaryCards summary={summary} loading={summaryLoading} />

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
                onAddSourceClick={() => setAddModalOpen(true)}
                onScanSource={handleScanSource}
                onDeleteSource={handleDeleteSource}
                onSourceUpdated={() => {
                  setBanner({ type: "info", text: "Source rules updated." });
                  loadSourcesAndSummary();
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
                <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
                  <span>
                    Ready to dry-run or execute queued recovery items with
                    SHA-256 verification?
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab("recovery_execution")}
                    className="rounded-md bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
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
          loadAssets();
          loadSourcesAndSummary();
        }}
        onQueuedForRecovery={() => {
          loadRecovery();
        }}
      />
    </div>
  );
};

export default App;