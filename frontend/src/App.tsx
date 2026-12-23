import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FolderPlus,
  Info,
  RefreshCw,
  X,
} from "lucide-react";
import { ApiError, apiClient } from "./api/client";
import { AssetMetadataDrawer } from "./components/AssetMetadataDrawer";
import { AssetsTable } from "./components/AssetsTable";
import { ScanHistoryPanel } from "./components/ScanHistoryPanel";
import { Sidebar, type NavTab } from "./components/Sidebar";
import { SourcesPanel } from "./components/SourcesPanel";
import { SummaryCards } from "./components/SummaryCards";
import type {
  AssetInventorySummary,
  AssetQueryParams,
  AssetSummaryResponse,
  HealthResponse,
  PaginatedResponse,
  ScanErrorResponse,
  ScanRunResponse,
  SourceResponse,
} from "./types/api";

interface ToastState {
  type: "success" | "error" | "info";
  message: string;
}

const DEFAULT_FILTERS: AssetQueryParams = {
  search: "",
  source_id: "",
  category: "",
  is_supported: "",
  discovery_status: "",
  page: 1,
  page_size: 25,
};

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>("assets");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState(false);

  const [sources, setSources] = useState<SourceResponse[]>([]);
  const [summary, setSummary] = useState<AssetInventorySummary | null>(null);
  const [assetsPage, setAssetsPage] =
    useState<PaginatedResponse<AssetSummaryResponse> | null>(null);
  const [scans, setScans] = useState<ScanRunResponse[]>([]);
  const [recentErrors, setRecentErrors] = useState<ScanErrorResponse[]>([]);
  const [totalErrors, setTotalErrors] = useState(0);

  const [filters, setFilters] = useState<AssetQueryParams>(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState("");
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [scanningSourceId, setScanningSourceId] = useState<string | null>(null);

  const [loadingGlobal, setLoadingGlobal] = useState(false);
  const [loadingAssets, setLoadingAssets] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback(
    (type: ToastState["type"], message: string) => {
      setToast({ type, message });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Debounce search input before updating API query filters
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((prev) => {
        if ((prev.search ?? "") === searchInput) return prev;
        return { ...prev, search: searchInput, page: 1 };
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchHealth = useCallback(async () => {
    try {
      const res = await apiClient.getHealth();
      setHealth(res);
      setHealthError(false);
    } catch {
      setHealth(null);
      setHealthError(true);
    }
  }, []);

  const fetchGlobalData = useCallback(async () => {
    setLoadingGlobal(true);
    try {
      const [sourcesRes, summaryRes, scansRes, errorsRes] = await Promise.all([
        apiClient.listSources(),
        apiClient.getInventorySummary(),
        apiClient.listScans(undefined, 25, 0),
        apiClient.listRecentErrors(undefined, 1, 25),
      ]);
      setSources(sourcesRes);
      setSummary(summaryRes);
      setScans(scansRes);
      setRecentErrors(errorsRes.items);
      setTotalErrors(errorsRes.total);
    } catch (err: unknown) {
      showToast(
        "error",
        err instanceof ApiError
          ? err.message
          : "Unable to connect to the scanner API. Ensure FastAPI is running on port 8000."
      );
    } finally {
      setLoadingGlobal(false);
    }
  }, [showToast]);

  const fetchAssets = useCallback(
    async (query: AssetQueryParams) => {
      setLoadingAssets(true);
      try {
        const res = await apiClient.listAssets(query);
        setAssetsPage(res);
      } catch (err: unknown) {
        showToast(
          "error",
          err instanceof ApiError ? err.message : "Failed to load assets."
        );
      } finally {
        setLoadingAssets(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void fetchHealth();
    void fetchGlobalData();
  }, [fetchHealth, fetchGlobalData]);

  useEffect(() => {
    void fetchAssets(filters);
  }, [fetchAssets, filters]);

  const handleRefreshAll = async () => {
    await Promise.all([
      fetchHealth(),
      fetchGlobalData(),
      fetchAssets(filters),
    ]);
  };

  const handleSourceCreated = (source: SourceResponse) => {
    showToast(
      "success",
      `Registered folder "${source.name}". Click "Scan Now" to discover assets.`
    );
    void fetchGlobalData();
  };

  const handleTriggerScan = async (source: SourceResponse) => {
    setScanningSourceId(source.id);
    try {
      const run = await apiClient.triggerScan(source.id);
      const errSuffix =
        run.error_count > 0 ? ` (${run.error_count} path errors)` : "";
      showToast(
        run.error_count > 0 ? "info" : "success",
        `Scan finished for "${source.name}": ${run.total_discovered} files discovered${errSuffix}.`
      );
      await Promise.all([fetchGlobalData(), fetchAssets(filters)]);
    } catch (err: unknown) {
      showToast(
        "error",
        err instanceof ApiError ? err.message : "Scan execution failed."
      );
    } finally {
      setScanningSourceId(null);
    }
  };

  const handleDeleteSource = async (source: SourceResponse) => {
    try {
      await apiClient.deleteSource(source.id);
      showToast(
        "success",
        `Removed "${source.name}" from the catalog. Files on disk were not touched.`
      );
      if (filters.source_id === source.id) {
        setFilters((prev) => ({ ...prev, source_id: "", page: 1 }));
      }
      await Promise.all([fetchGlobalData(), fetchAssets(filters)]);
    } catch (err: unknown) {
      showToast(
        "error",
        err instanceof ApiError ? err.message : "Failed to remove source."
      );
    }
  };

  const handleViewSourceAssets = (sourceId: string) => {
    setFilters((prev) => ({ ...prev, source_id: sourceId, page: 1 }));
    setActiveTab("assets");
  };

  const handleFilterChange = (next: Partial<AssetQueryParams>) => {
    setFilters((prev) => ({ ...prev, ...next }));
  };

  const handleResetFilters = () => {
    setSearchInput("");
    setFilters(DEFAULT_FILTERS);
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        health={health}
        healthError={healthError}
        onRefreshHealth={() => void fetchHealth()}
        counts={{
          assets: summary?.total_assets ?? 0,
          sources: sources.length,
          errors: totalErrors,
        }}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white/95 px-6 py-4 backdrop-blur">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {activeTab === "assets"
                ? "Asset Inventory"
                : activeTab === "sources"
                  ? "Data Sources"
                  : "Scan History & Errors"}
            </h2>
            <p className="text-xs text-slate-500">
              Enterprise Data Recovery & Scanning Engine · Local-First Console
            </p>
          </div>

          <div className="flex items-center gap-2">
            {activeTab !== "sources" && (
              <button
                type="button"
                onClick={() => setActiveTab("sources")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                Manage Folders
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleRefreshAll()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  loadingGlobal || loadingAssets ? "animate-spin" : ""
                }`}
              />
              Refresh
            </button>
          </div>
        </header>

        <main className="flex-1 space-y-6 p-6">
          {toast && (
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm shadow-sm ${
                toast.type === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : toast.type === "error"
                    ? "border-rose-200 bg-rose-50 text-rose-900"
                    : "border-blue-200 bg-blue-50 text-blue-900"
              }`}
            >
              <div className="flex items-center gap-2.5">
                {toast.type === "success" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : toast.type === "error" ? (
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                ) : (
                  <Info className="h-4 w-4 shrink-0 text-blue-600" />
                )}
                <span>{toast.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="rounded p-1 opacity-70 hover:bg-black/5 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {activeTab === "assets" && (
            <>
              <SummaryCards summary={summary} loading={loadingGlobal} />
              <AssetsTable
                assets={assetsPage?.items ?? []}
                total={assetsPage?.total ?? 0}
                page={filters.page ?? 1}
                pageSize={filters.page_size ?? 25}
                loading={loadingAssets}
                sources={sources}
                filters={filters}
                searchInput={searchInput}
                onSearchInputChange={setSearchInput}
                onFilterChange={handleFilterChange}
                onResetFilters={handleResetFilters}
                onPageChange={(nextPage) =>
                  handleFilterChange({ page: nextPage })
                }
                onSelectAsset={(assetId) => setSelectedAssetId(assetId)}
              />
            </>
          )}

          {activeTab === "sources" && (
            <SourcesPanel
              sources={sources}
              loading={loadingGlobal}
              scanningSourceId={scanningSourceId}
              onRefresh={() => void fetchGlobalData()}
              onSourceCreated={handleSourceCreated}
              onTriggerScan={(src) => void handleTriggerScan(src)}
              onDeleteSource={(src) => void handleDeleteSource(src)}
              onViewSourceAssets={handleViewSourceAssets}
            />
          )}

          {activeTab === "history" && (
            <ScanHistoryPanel
              scans={scans}
              recentErrors={recentErrors}
              totalErrors={totalErrors}
              loading={loadingGlobal}
              onRefresh={() => void fetchGlobalData()}
            />
          )}
        </main>
      </div>

      <AssetMetadataDrawer
        assetId={selectedAssetId}
        onClose={() => setSelectedAssetId(null)}
      />
    </div>
  );
}

export default App;