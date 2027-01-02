import React, { useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  FolderSearch,
  PieChart as PieChartIcon,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  AssetInventorySummary,
  ScanRunResponse,
  SourceResponse,
} from "../types/api";

interface AnalyticsChartsProps {
  summary: AssetInventorySummary | null;
  sources: SourceResponse[];
  scans: ScanRunResponse[];
  selectedSourceId: string;
  loading?: boolean;
  onSelectSource: (sourceId: string) => void;
  onOpenSources: () => void;
}

interface TooltipPayloadEntry {
  name?: string;
  value?: number;
  color?: string;
  payload?: Record<string, unknown>;
}

const DarkTooltip: React.FC<{
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: string;
}> = ({ active, payload, label }) => {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="eds-chart-tooltip rounded-xl px-3 py-2 text-xs text-slate-100">
      {label && (
        <div className="mb-1.5 font-semibold text-white border-b border-white/10 pb-1">
          {label}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={`${entry.name ?? "v"}-${idx}`} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || "#3b82f6" }}
              />
              {entry.name}
            </span>
            <span className="font-semibold text-white tabular-nums">
              {Number(entry.value ?? 0).toLocaleString()}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

function shortLabel(text: string, maxLen = 14): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

function shortDateTick(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 10);
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

export const AnalyticsCharts: React.FC<AnalyticsChartsProps> = ({
  summary,
  sources,
  scans,
  selectedSourceId,
  loading = false,
  onSelectSource,
  onOpenSources,
}) => {
  const [donutMode, setDonutMode] = useState<"health" | "support">("health");

  const donutData = useMemo(() => {
    if (!summary) return [];
    if (donutMode === "support") {
      return [
        {
          name: "Supported",
          value: summary.supported_assets,
          color: "#10b981",
          gradId: "edsPieEmerald",
        },
        {
          name: "Unsupported",
          value: summary.unsupported_assets,
          color: "#3b82f6",
          gradId: "edsPieBlue",
        },
      ].filter((d) => d.value > 0);
    }

    const unflagged = Math.max(
      0,
      summary.total_assets - summary.flagged_assets - summary.missing_assets
    );
    return [
      {
        name: "Unflagged",
        value: unflagged,
        color: "#2563eb",
        gradId: "edsPieBlue",
      },
      {
        name: "Flagged / Corrupted",
        value: summary.flagged_assets,
        color: "#f59e0b",
        gradId: "edsPieAmber",
      },
      {
        name: "Missing",
        value: summary.missing_assets,
        color: "#64748b",
        gradId: "edsPieSlate",
      },
    ].filter((d) => d.value > 0);
  }, [summary, donutMode]);

  const sourceChartData = useMemo(() => {
    return [...sources]
      .sort((a, b) => b.asset_count - a.asset_count)
      .slice(0, 6)
      .map((src) => ({
        source_id: src.id,
        name: src.name,
        shortName: shortLabel(src.name, 14),
        assets: src.asset_count,
      }));
  }, [sources]);

  const scanTrendData = useMemo(() => {
    return [...scans]
      .sort(
        (a, b) =>
          new Date(a.started_at).getTime() - new Date(b.started_at).getTime()
      )
      .slice(-12)
      .map((run, idx) => ({
        label: `${shortDateTick(run.started_at)} #${idx + 1}`,
        tick: shortDateTick(run.started_at),
        discovered: run.total_discovered,
        supported: run.supported_count,
        errors: run.error_count,
      }));
  }, [scans]);

  const trendErrors = useMemo(
    () => scanTrendData.reduce((acc, r) => acc + r.errors, 0),
    [scanTrendData]
  );

  const totalAssets = summary?.total_assets ?? 0;

  return (
    <section
      aria-label="Analytics overview"
      className="grid grid-cols-1 lg:grid-cols-12 gap-4 eds-fade-up"
    >
      {/* 1. Asset Composition Donut */}
      <div className="eds-card-3d rounded-2xl p-4 lg:col-span-4 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-100 text-blue-600 inline-flex items-center justify-center shrink-0">
              <PieChartIcon className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 truncate">
                Asset Distribution
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {selectedSourceId ? "Scoped to selected source" : "Across all sources"}
              </p>
            </div>
          </div>

          <div className="inline-flex p-0.5 rounded-lg bg-slate-100 border border-slate-200/80 shrink-0">
            <button
              type="button"
              onClick={() => setDonutMode("health")}
              className={`px-2 py-1 rounded-md text-[10.5px] font-semibold transition ${
                donutMode === "health"
                  ? "bg-white text-blue-700 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Health
            </button>
            <button
              type="button"
              onClick={() => setDonutMode("support")}
              className={`px-2 py-1 rounded-md text-[10.5px] font-semibold transition ${
                donutMode === "support"
                  ? "bg-white text-blue-700 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Support
            </button>
          </div>
        </div>

        {loading && !summary ? (
          <div className="eds-shimmer h-[210px] w-full rounded-xl" />
        ) : donutData.length === 0 ? (
          <div className="h-[210px] flex flex-col items-center justify-center text-center text-xs text-slate-500">
            No indexed assets yet. Run a source scan to populate charts.
          </div>
        ) : (
          <div className="flex flex-col flex-1">
            <div className="relative h-[168px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <defs>
                    <linearGradient id="edsPieBlue" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#60a5fa" />
                      <stop offset="100%" stopColor="#1d4ed8" />
                    </linearGradient>
                    <linearGradient id="edsPieEmerald" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#34d399" />
                      <stop offset="100%" stopColor="#059669" />
                    </linearGradient>
                    <linearGradient id="edsPieAmber" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#fcd34d" />
                      <stop offset="100%" stopColor="#d97706" />
                    </linearGradient>
                    <linearGradient id="edsPieSlate" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#94a3b8" />
                      <stop offset="100%" stopColor="#475569" />
                    </linearGradient>
                  </defs>
                  <Pie
                    data={donutData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={74}
                    paddingAngle={3}
                    cornerRadius={6}
                    stroke="rgba(255,255,255,0.85)"
                    strokeWidth={2}
                  >
                    {donutData.map((entry) => (
                      <Cell key={entry.name} fill={`url(#${entry.gradId})`} />
                    ))}
                  </Pie>
                  <Tooltip content={<DarkTooltip />} />
                </PieChart>
              </ResponsiveContainer>

              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Total
                </span>
                <span className="text-lg font-bold text-slate-900 tabular-nums leading-tight">
                  {totalAssets.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="mt-2 space-y-1.5 border-t border-slate-100 pt-2.5">
              {donutData.map((entry) => {
                const share =
                  totalAssets > 0
                    ? ((entry.value / totalAssets) * 100).toFixed(
                        entry.value / totalAssets < 0.01 ? 1 : 0
                      )
                    : "0";
                return (
                  <div
                    key={entry.name}
                    className="flex items-center justify-between text-xs"
                  >
                    <span className="inline-flex items-center gap-2 text-slate-600 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm"
                        style={{ backgroundColor: entry.color }}
                      />
                      <span className="truncate">{entry.name}</span>
                    </span>
                    <span className="font-semibold text-slate-800 tabular-nums shrink-0">
                      {entry.value.toLocaleString()}{" "}
                      <span className="text-slate-400 font-medium">({share}%)</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 2. Assets by Source (Interactive Drill-down Bar Chart) */}
      <div className="eds-card-3d rounded-2xl p-4 lg:col-span-4 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-sky-50 border border-sky-100 text-sky-600 inline-flex items-center justify-center shrink-0">
              <BarChart3 className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 truncate">
                Assets by Source
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                Click a bar to filter dashboard scope
              </p>
            </div>
          </div>

          {selectedSourceId && (
            <button
              type="button"
              onClick={() => onSelectSource("")}
              className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 bg-blue-50 px-2 py-1 rounded-md shrink-0"
            >
              Clear
            </button>
          )}
        </div>

        {loading && sources.length === 0 ? (
          <div className="eds-shimmer h-[220px] w-full rounded-xl" />
        ) : sourceChartData.length === 0 ? (
          <div className="h-[220px] flex flex-col items-center justify-center text-center gap-2 px-4">
            <FolderSearch className="w-7 h-7 text-slate-300" />
            <p className="text-xs text-slate-500">
              No sources registered yet.
            </p>
            <button
              type="button"
              onClick={onOpenSources}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Add your first source →
            </button>
          </div>
        ) : (
          <div className="h-[225px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sourceChartData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="edsBarActive" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#1d4ed8" />
                    <stop offset="100%" stopColor="#38bdf8" />
                  </linearGradient>
                  <linearGradient id="edsBarMuted" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#93c5fd" />
                    <stop offset="100%" stopColor="#cbd5e1" />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  horizontal={false}
                  strokeDasharray="3 3"
                  stroke="#e2e8f0"
                />
                <XAxis
                  type="number"
                  tick={{ fill: "#64748b", fontSize: 10.5 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) =>
                    v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : String(v)
                  }
                />
                <YAxis
                  type="category"
                  dataKey="shortName"
                  width={92}
                  tick={{ fill: "#334155", fontSize: 11, fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "rgba(37, 99, 235, 0.06)" }}
                  content={<DarkTooltip />}
                />
                <Bar
                  dataKey="assets"
                  name="Assets"
                  radius={[0, 8, 8, 0]}
                  barSize={18}
                >
                  {sourceChartData.map((entry) => {
                    const isFocused =
                      !selectedSourceId || selectedSourceId === entry.source_id;
                    return (
                      <Cell
                        key={entry.source_id}
                        cursor="pointer"
                        fill={
                          isFocused
                            ? "url(#edsBarActive)"
                            : "url(#edsBarMuted)"
                        }
                        onClick={() =>
                          onSelectSource(
                            selectedSourceId === entry.source_id
                              ? ""
                              : entry.source_id
                          )
                        }
                      />
                    );
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* 3. Scan Run Activity Gradient Area Chart */}
      <div className="eds-card-3d rounded-2xl p-4 lg:col-span-4 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-100 text-emerald-600 inline-flex items-center justify-center shrink-0">
              <Activity className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 truncate">
                Scan Run Activity
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                Last {scanTrendData.length} indexed run{scanTrendData.length === 1 ? "" : "s"}
              </p>
            </div>
          </div>

          {scanTrendData.length > 0 && (
            <span
              className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full shrink-0 border ${
                trendErrors > 0
                  ? "bg-rose-50 text-rose-700 border-rose-200"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
              }`}
            >
              {trendErrors > 0 ? `${trendErrors} errors` : "Clean runs"}
            </span>
          )}
        </div>

        {loading && scans.length === 0 ? (
          <div className="eds-shimmer h-[220px] w-full rounded-xl" />
        ) : scanTrendData.length === 0 ? (
          <div className="h-[220px] flex flex-col items-center justify-center text-center gap-2 px-4">
            <Activity className="w-7 h-7 text-slate-300" />
            <p className="text-xs text-slate-500">
              No scan runs recorded yet for this scope.
            </p>
            <button
              type="button"
              onClick={onOpenSources}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Open Sources &amp; Run Scan →
            </button>
          </div>
        ) : (
          <div className="h-[225px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={scanTrendData}
                margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="edsAreaBlue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.34} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="edsAreaEmerald" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  vertical={false}
                  strokeDasharray="3 3"
                  stroke="#e2e8f0"
                />
                <XAxis
                  dataKey="tick"
                  tick={{ fill: "#64748b", fontSize: 10.5 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#64748b", fontSize: 10.5 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) =>
                    v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : String(v)
                  }
                />
                <Tooltip
                  cursor={{ stroke: "#2563eb", strokeWidth: 1, strokeDasharray: "3 3" }}
                  content={<DarkTooltip />}
                />
                <Area
                  type="monotone"
                  dataKey="discovered"
                  name="Discovered"
                  stroke="#2563eb"
                  strokeWidth={2.2}
                  fill="url(#edsAreaBlue)"
                  dot={{ r: scanTrendData.length <= 4 ? 3.5 : 2, fill: "#2563eb", stroke: "#fff", strokeWidth: 1.5 }}
                  activeDot={{ r: 5, fill: "#1d4ed8", stroke: "#fff", strokeWidth: 2 }}
                />
                <Area
                  type="monotone"
                  dataKey="supported"
                  name="Supported"
                  stroke="#10b981"
                  strokeWidth={2}
                  fill="url(#edsAreaEmerald)"
                  dot={{ r: scanTrendData.length <= 4 ? 3 : 0, fill: "#10b981", stroke: "#fff", strokeWidth: 1.5 }}
                  activeDot={{ r: 4.5, fill: "#059669", stroke: "#fff", strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  );
};