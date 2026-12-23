import { AlertTriangle, CheckCircle2, Files, FileX2 } from "lucide-react";
import type { AssetInventorySummary } from "../types/api";

interface SummaryCardsProps {
  summary: AssetInventorySummary | null;
  loading: boolean;
}

export function SummaryCards({ summary, loading }: SummaryCardsProps) {
  const cards = [
    {
      label: "Total Discovered Assets",
      value: summary?.total_assets ?? 0,
      subtext: "Cataloged across registered folders",
      icon: Files,
      iconBg: "bg-blue-50 text-blue-600",
    },
    {
      label: "Supported Formats",
      value: summary?.supported_assets ?? 0,
      subtext: "CSV, Excel, Parquet, JSON, PDF, DOCX",
      icon: CheckCircle2,
      iconBg: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Unsupported / Skipped",
      value: summary?.unsupported_assets ?? 0,
      subtext: "Temp files, binaries, legacy docs",
      icon: FileX2,
      iconBg: "bg-slate-100 text-slate-600",
    },
    {
      label: "Missing / Scan Errors",
      value: (summary?.missing_assets ?? 0) + (summary?.total_errors ?? 0),
      subtext: `${summary?.missing_assets ?? 0} missing · ${summary?.total_errors ?? 0} errors`,
      icon: AlertTriangle,
      iconBg: "bg-amber-50 text-amber-600",
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  {card.label}
                </p>
                <p className="mt-2 text-2xl font-bold text-slate-900">
                  {loading && !summary ? "—" : card.value.toLocaleString("en-IN")}
                </p>
              </div>
              <div className={`rounded-lg p-2.5 ${card.iconBg}`}>
                <Icon className="h-5 w-5" />
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-500">{card.subtext}</p>
          </div>
        );
      })}
    </div>
  );
}