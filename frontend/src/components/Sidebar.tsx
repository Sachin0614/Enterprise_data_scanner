import React from "react";
import {
  Briefcase,
  Copy,
  Database,
  FolderCog,
  History,
  Network,
  PackageCheck,
  PlayCircle,
  Search,
  ShieldAlert,
} from "lucide-react";

export type NavTab =
  | "inventory"
  | "sources"
  | "duplicates"
  | "recovery"
  | "scans"
  | "content_search"
  | "compliance_risk"
  | "recovery_execution"
  | "jobs_reports"
  | "network_integrations";

export interface NavItem {
  id: NavTab;
  label: string;
  shortLabel: string;
  subtitle: string;
  icon: React.ReactNode;
  badgeKey?: "sources" | "flagged" | "duplicates" | "recovery";
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Discovery & Triage",
    items: [
      {
        id: "inventory",
        label: "Asset Inventory",
        shortLabel: "Inventory",
        subtitle: "Files & triage",
        icon: <Database className="w-[18px] h-[18px]" />,
        badgeKey: "flagged",
      },
      {
        id: "sources",
        label: "Sources & Rules",
        shortLabel: "Sources",
        subtitle: "Folders & ignores",
        icon: <FolderCog className="w-[18px] h-[18px]" />,
        badgeKey: "sources",
      },
      {
        id: "duplicates",
        label: "Duplicates",
        shortLabel: "Duplicates",
        subtitle: "SHA-256 matches",
        icon: <Copy className="w-[18px] h-[18px]" />,
        badgeKey: "duplicates",
      },
      {
        id: "recovery",
        label: "Recovery Queue",
        shortLabel: "Recovery",
        subtitle: "Manifest & export",
        icon: <PackageCheck className="w-[18px] h-[18px]" />,
        badgeKey: "recovery",
      },
      {
        id: "scans",
        label: "Scan History",
        shortLabel: "Scans",
        subtitle: "Runs & errors",
        icon: <History className="w-[18px] h-[18px]" />,
      },
    ],
  },
  {
    title: "Intelligence & Ops",
    items: [
      {
        id: "content_search",
        label: "Content Search",
        shortLabel: "Search",
        subtitle: "FTS5 full-text",
        icon: <Search className="w-[18px] h-[18px]" />,
      },
      {
        id: "compliance_risk",
        label: "Compliance & Risk",
        shortLabel: "Compliance",
        subtitle: "PII, secrets & score",
        icon: <ShieldAlert className="w-[18px] h-[18px]" />,
      },
      {
        id: "recovery_execution",
        label: "Execute & Audit",
        shortLabel: "Execute",
        subtitle: "Dry-run & SHA-256",
        icon: <PlayCircle className="w-[18px] h-[18px]" />,
      },
      {
        id: "jobs_reports",
        label: "Jobs & Reports",
        shortLabel: "Jobs & Reports",
        subtitle: "Async queue & exports",
        icon: <Briefcase className="w-[18px] h-[18px]" />,
      },
      {
        id: "network_integrations",
        label: "Network & Integrations",
        shortLabel: "Network",
        subtitle: "SMB shares & webhooks",
        icon: <Network className="w-[18px] h-[18px]" />,
      },
    ],
  },
];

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

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  counts,
}) => {
  return (
    <aside
      className="w-[272px] shrink-0 h-full text-slate-100 flex flex-col border-r border-slate-800/80 overflow-hidden"
      style={{
        background:
          "linear-gradient(180deg, #060e1f 0%, #0b1b3a 62%, #071226 100%)",
      }}
    >
      <div className="shrink-0 px-5 py-5 border-b border-white/10">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/15 border border-blue-400/25 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-widest text-blue-300">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 eds-live-dot" />
          Enterprise Edition
        </div>
        <h1 className="mt-2.5 text-lg font-bold tracking-tight text-white">
          Enterprise Scanner
        </h1>
        <p className="mt-0.5 text-xs text-slate-400">
          Discovery, Compliance &amp; Recovery
        </p>
      </div>

      <nav className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-5">
        {NAV_SECTIONS.map((section) => (
          <div key={section.title}>
            <div className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {section.title}
            </div>
            <div className="space-y-1">
              {section.items.map((item) => {
                const isActive = activeTab === item.id;
                const badge = item.badgeKey ? counts[item.badgeKey] : 0;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    className={`w-full flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left transition ${
                      isActive
                        ? "bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-[0_6px_18px_-6px_rgba(37,99,235,0.65)] ring-1 ring-blue-300/30"
                        : "text-slate-200 hover:bg-white/[0.06] hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`shrink-0 ${
                          isActive ? "text-white" : "text-slate-400"
                        }`}
                      >
                        {item.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[14.5px] font-semibold leading-tight truncate">
                          {item.label}
                        </div>
                        <div
                          className={`text-xs truncate mt-0.5 ${
                            isActive ? "text-blue-100" : "text-slate-400"
                          }`}
                        >
                          {item.subtitle}
                        </div>
                      </div>
                    </div>

                    {badge > 0 && (
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                          isActive
                            ? "bg-white/20 text-white"
                            : "bg-slate-800/90 text-slate-200 border border-white/10"
                        }`}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </aside>
  );
};

export default Sidebar;