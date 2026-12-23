import {
  Activity,
  Database,
  FolderOpen,
  History,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import type { HealthResponse } from "../types/api";

export type NavTab = "assets" | "sources" | "history";

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  health: HealthResponse | null;
  healthError: boolean;
  onRefreshHealth: () => void;
  counts: {
    assets: number;
    sources: number;
    errors: number;
  };
}

export function Sidebar({
  activeTab,
  onSelectTab,
  health,
  healthError,
  onRefreshHealth,
  counts,
}: SidebarProps) {
  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: typeof Database;
    badge?: number;
    badgeAlert?: boolean;
  }> = [
    {
      id: "assets",
      label: "Asset Inventory",
      icon: Database,
      badge: counts.assets,
    },
    {
      id: "sources",
      label: "Data Sources",
      icon: FolderOpen,
      badge: counts.sources,
    },
    {
      id: "history",
      label: "Scan History & Errors",
      icon: History,
      badge: counts.errors,
      badgeAlert: counts.errors > 0,
    },
  ];

  const isHealthy = !healthError && health?.status === "ok";

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-5 py-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-slate-900">
              Data Scanner
            </h1>
            <p className="text-xs text-slate-500">Phase 1 · Read-Only</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 p-3">
        <p className="px-3 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Workspace
        </p>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                isActive
                  ? "bg-blue-50 text-blue-700"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon
                  className={`h-4 w-4 ${
                    isActive ? "text-blue-600" : "text-slate-400"
                  }`}
                />
                {item.label}
              </span>
              {item.badge !== undefined && (
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    item.badgeAlert
                      ? "bg-amber-100 text-amber-800"
                      : isActive
                        ? "bg-blue-100 text-blue-700"
                        : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Activity className="h-3.5 w-3.5 text-slate-500" />
              Engine Status
            </span>
            <button
              type="button"
              onClick={onRefreshHealth}
              title="Refresh engine status"
              className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2 flex items-center gap-2">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                isHealthy ? "bg-emerald-500" : "bg-rose-500"
              }`}
            />
            <span
              className={`text-xs font-medium ${
                isHealthy ? "text-emerald-700" : "text-rose-700"
              }`}
            >
              {isHealthy ? "API & SQLite Connected" : "Backend Offline"}
            </span>
          </div>

          {health && (
            <p className="mt-1.5 text-[11px] text-slate-500">
              v{health.version} · DB: {health.database_status}
            </p>
          )}
        </div>
      </div>
    </aside>
  );
}