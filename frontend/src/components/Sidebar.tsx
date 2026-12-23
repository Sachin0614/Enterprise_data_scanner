import React from "react";

export type NavTab =
  | "inventory"
  | "sources"
  | "duplicates"
  | "recovery"
  | "scans";

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  counts: {
    sources: number;
    flagged: number;
    duplicates: number;
    recovery: number;
  };
}

const NAV_ITEMS: { id: NavTab; label: string; subtitle: string }[] = [
  { id: "inventory", label: "Asset Inventory", subtitle: "Files & triage" },
  { id: "sources", label: "Sources & Rules", subtitle: "Folders & ignores" },
  { id: "duplicates", label: "Duplicates", subtitle: "SHA-256 matches" },
  { id: "recovery", label: "Recovery Queue", subtitle: "Manifest & export" },
  { id: "scans", label: "Scan History", subtitle: "Runs & errors" },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  counts,
}) => {
  const getBadge = (id: NavTab): number | null => {
    if (id === "sources") return counts.sources;
    if (id === "inventory" && counts.flagged > 0) return counts.flagged;
    if (id === "duplicates" && counts.duplicates > 0) return counts.duplicates;
    if (id === "recovery" && counts.recovery > 0) return counts.recovery;
    return null;
  };

  return (
    <aside className="w-64 shrink-0 border-r border-slate-200 bg-slate-900 text-slate-100 flex flex-col">
      <div className="px-5 py-5 border-b border-slate-800">
        <div className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
          Phase 2 Engine
        </div>
        <h1 className="text-lg font-bold tracking-tight mt-0.5">
          Enterprise Scanner
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Discovery, Hashing &amp; Recovery
        </p>
      </div>

      <nav className="flex-1 p-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          const badge = getBadge(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`w-full text-left px-3.5 py-2.5 rounded-lg transition flex items-center justify-between ${
                isActive
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <div>
                <div className="text-sm font-medium">{item.label}</div>
                <div
                  className={`text-xs ${
                    isActive ? "text-indigo-100" : "text-slate-400"
                  }`}
                >
                  {item.subtitle}
                </div>
              </div>
              {badge !== null && (
                <span
                  className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                    isActive
                      ? "bg-white/20 text-white"
                      : item.id === "inventory"
                        ? "bg-amber-500/20 text-amber-300"
                        : "bg-slate-800 text-slate-300"
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </aside>
  );
};