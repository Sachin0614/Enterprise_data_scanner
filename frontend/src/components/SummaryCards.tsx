import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Database,
  FileX,
  XCircle,
} from "lucide-react";
import type { AssetInventorySummary } from "../types/api";

export type KpiActionKey =
  | "all"
  | "supported"
  | "flagged"
  | "duplicates"
  | "missing"
  | "errors";

interface SummaryCardsProps {
  summary: AssetInventorySummary | null;
  loading?: boolean;
  onCardClick?: (action: KpiActionKey) => void;
}

function useAnimatedNumber(target: number, disabled: boolean): number {
  const [display, setDisplay] = useState(target);
  const prevRef = useRef(target);

  useEffect(() => {
    if (disabled) {
      prevRef.current = target;
      setDisplay(target);
      return;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      prevRef.current = target;
      setDisplay(target);
      return;
    }

    const startVal = prevRef.current;
    const diff = target - startVal;
    if (diff === 0) {
      setDisplay(target);
      return;
    }

    let rafId = 0;
    const duration = 520;
    const started = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(startVal + diff * eased));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        prevRef.current = target;
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, disabled]);

  return display;
}

interface KpiCardItem {
  key: KpiActionKey;
  label: string;
  value: number;
  pctLabel?: string;
  valueClass: string;
  iconBg: string;
  iconColor: string;
  barGradient: string;
  badgeClass: string;
  icon: React.ReactNode;
}

const KpiTile: React.FC<{
  item: KpiCardItem;
  loading: boolean;
  index: number;
  onClick?: () => void;
}> = ({ item, loading, index, onClick }) => {
  const animatedVal = useAnimatedNumber(item.value, loading);

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const px = x / rect.width - 0.5;
    const py = y / rect.height - 0.5;
    e.currentTarget.style.setProperty("--mx", `${x}px`);
    e.currentTarget.style.setProperty("--my", `${y}px`);
    e.currentTarget.style.setProperty("--ry", `${(px * 6).toFixed(2)}deg`);
    e.currentTarget.style.setProperty("--rx", `${(-py * 6).toFixed(2)}deg`);
  };

  const handleMouseLeave = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.style.setProperty("--rx", "0deg");
    e.currentTarget.style.setProperty("--ry", "0deg");
  };

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{ animationDelay: `${index * 45}ms` }}
      className="eds-kpi-3d eds-fade-up rounded-2xl px-4 py-3.5 text-left w-full group focus:outline-none focus:ring-2 focus:ring-blue-500/40"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11.5px] font-semibold text-slate-500 tracking-tight leading-snug">
          {item.label}
        </span>
        <span
          className={`w-7 h-7 rounded-lg shrink-0 inline-flex items-center justify-center shadow-inner ${item.iconBg} ${item.iconColor}`}
        >
          {item.icon}
        </span>
      </div>

      <div className="mt-2.5 flex items-baseline justify-between gap-2">
        {loading ? (
          <div className="eds-shimmer h-7 w-20 rounded-md" />
        ) : (
          <span
            className={`text-[24px] leading-none font-bold tracking-tight tabular-nums ${item.valueClass}`}
          >
            {animatedVal.toLocaleString()}
          </span>
        )}

        {!loading && item.pctLabel && (
          <span
            className={`text-[10.5px] font-semibold px-1.5 py-0.5 rounded-full tabular-nums ${item.badgeClass}`}
          >
            {item.pctLabel}
          </span>
        )}
      </div>

      {/* Subtle 3D bottom sheen accent bar */}
      <div
        className={`absolute bottom-0 left-0 right-0 h-[3px] opacity-75 group-hover:opacity-100 transition-opacity bg-gradient-to-r ${item.barGradient}`}
      />
    </button>
  );
};

export const SummaryCards: React.FC<SummaryCardsProps> = ({
  summary,
  loading = false,
  onCardClick,
}) => {
  const total = summary?.total_assets ?? 0;
  const pct = (n: number) =>
    total > 0 ? `${((n / total) * 100).toFixed(n > 0 && n / total < 0.01 ? 1 : 0)}%` : undefined;

  const cards: KpiCardItem[] = [
    {
      key: "all",
      label: "Total Assets",
      value: total,
      valueClass: "text-slate-900",
      iconBg: "bg-blue-50 border border-blue-100",
      iconColor: "text-blue-600",
      barGradient: "from-blue-600 via-sky-500 to-blue-400",
      badgeClass: "bg-blue-50 text-blue-700",
      icon: <Database className="w-3.5 h-3.5" />,
    },
    {
      key: "supported",
      label: "Supported",
      value: summary?.supported_assets ?? 0,
      pctLabel: pct(summary?.supported_assets ?? 0),
      valueClass: "text-emerald-700",
      iconBg: "bg-emerald-50 border border-emerald-100",
      iconColor: "text-emerald-600",
      barGradient: "from-emerald-500 via-teal-400 to-emerald-400",
      badgeClass: "bg-emerald-50 text-emerald-700 border border-emerald-100",
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
    },
    {
      key: "flagged",
      label: "Flagged / Corrupted",
      value: summary?.flagged_assets ?? 0,
      pctLabel: pct(summary?.flagged_assets ?? 0),
      valueClass: "text-amber-700",
      iconBg: "bg-amber-50 border border-amber-100",
      iconColor: "text-amber-600",
      barGradient: "from-amber-500 via-orange-400 to-amber-300",
      badgeClass: "bg-amber-50 text-amber-700 border border-amber-100",
      icon: <AlertTriangle className="w-3.5 h-3.5" />,
    },
    {
      key: "duplicates",
      label: "Duplicate Groups",
      value: summary?.duplicate_groups ?? 0,
      valueClass: "text-blue-700",
      iconBg: "bg-sky-50 border border-sky-100",
      iconColor: "text-sky-600",
      barGradient: "from-sky-500 via-blue-500 to-blue-400",
      badgeClass: "bg-sky-50 text-sky-700 border border-sky-100",
      icon: <Copy className="w-3.5 h-3.5" />,
    },
    {
      key: "missing",
      label: "Missing",
      value: summary?.missing_assets ?? 0,
      pctLabel: pct(summary?.missing_assets ?? 0),
      valueClass: "text-slate-700",
      iconBg: "bg-slate-100 border border-slate-200",
      iconColor: "text-slate-600",
      barGradient: "from-slate-500 via-slate-400 to-slate-300",
      badgeClass: "bg-slate-100 text-slate-600 border border-slate-200",
      icon: <FileX className="w-3.5 h-3.5" />,
    },
    {
      key: "errors",
      label: "Scan Errors",
      value: summary?.total_errors ?? 0,
      valueClass: (summary?.total_errors ?? 0) > 0 ? "text-rose-700" : "text-slate-700",
      iconBg:
        (summary?.total_errors ?? 0) > 0
          ? "bg-rose-50 border border-rose-100"
          : "bg-slate-100 border border-slate-200",
      iconColor: (summary?.total_errors ?? 0) > 0 ? "text-rose-600" : "text-slate-500",
      barGradient:
        (summary?.total_errors ?? 0) > 0
          ? "from-rose-500 via-red-400 to-rose-300"
          : "from-slate-400 to-slate-300",
      badgeClass: "bg-rose-50 text-rose-700 border border-rose-100",
      icon: <XCircle className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
      {cards.map((card, idx) => (
        <KpiTile
          key={card.key}
          item={card}
          loading={loading}
          index={idx}
          onClick={onCardClick ? () => onCardClick(card.key) : undefined}
        />
      ))}
    </div>
  );
};