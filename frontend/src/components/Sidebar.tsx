import React from "react";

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

interface NavItem {
  id: NavTab;
  label: string;
  subtitle: string;
  badge?: number;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  counts,
}) => {
  const sections: NavSection[] = [
    {
      title: "Discovery & Triage",
      items: [
        {
          id: "inventory",
          label: "Asset Inventory",
          subtitle: "Files & triage",
          badge: counts.flagged,
        },
        {
          id: "sources",
          label: "Sources & Rules",
          subtitle: "Folders & ignores",
          badge: counts.sources,
        },
        {
          id: "duplicates",
          label: "Duplicates",
          subtitle: "SHA-256 matches",
          badge: counts.duplicates,
        },
        {
          id: "recovery",
          label: "Recovery Queue",
          subtitle: "Manifest & export",
          badge: counts.recovery,
        },
        {
          id: "scans",
          label: "Scan History",
          subtitle: "Runs & errors",
        },
      ],
    },
    {
      title: "Intelligence & Ops",
      items: [
        {
          id: "content_search",
          label: "Content Search",
          subtitle: "FTS5 full-text",
        },
        {
          id: "compliance_risk",
          label: "Compliance & Risk",
          subtitle: "PII, secrets & score",
        },
        {
          id: "recovery_execution",
          label: "Execute & Audit",
          subtitle: "Dry-run & SHA-256",
        },
        {
          id: "jobs_reports",
          label: "Jobs & Reports",
          subtitle: "Async queue & exports",
        },
        {
          id: "network_integrations",
          label: "Network & Integrations",
          subtitle: "SMB shares & webhooks",
        },
      ],
    },
  ];

  return (
    <aside className="w-64 shrink-0 h-full bg-slate-900 text-slate-100 flex flex-col border-r border-slate-800 overflow-hidden">
      <div className="shrink-0 px-5 py-5 border-b border-slate-800">
        <div className="text-[11px] font-semibold uppercase tracking-widest text-indigo-400">
          Enterprise Edition
        </div>
        <h1 className="mt-1 text-lg font-bold tracking-tight text-white">
          Enterprise Scanner
        </h1>
        <p className="mt-0.5 text-xs text-slate-400">
          Discovery, Compliance &amp; Recovery
        </p>
      </div>

      <nav className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-5">
        {sections.map((section) => (
          <div key={section.title}>
            <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {section.title}
            </div>
            <div className="space-y-1">
              {section.items.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    className={`w-full flex items-center justify-between rounded-xl px-3.5 py-2 text-left transition ${
                      isActive
                        ? "bg-indigo-600 text-white shadow-sm"
                        : "text-slate-300 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">
                        {item.label}
                      </div>
                      <div
                        className={`text-xs truncate ${
                          isActive ? "text-indigo-100" : "text-slate-400"
                        }`}
                      >
                        {item.subtitle}
                      </div>
                    </div>

                    {item.badge !== undefined && item.badge > 0 && (
                      <span
                        className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                          isActive
                            ? "bg-indigo-500 text-white"
                            : "bg-slate-800 text-slate-300"
                        }`}
                      >
                        {item.badge}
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