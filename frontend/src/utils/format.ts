export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatDuration(
  startedAt: string,
  finishedAt: string | null
): string {
  if (!finishedAt) return "Running...";
  const startMs = new Date(startedAt).getTime();
  const endMs = new Date(finishedAt).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return "—";
  const diffMs = Math.max(0, endMs - startMs);
  if (diffMs < 1000) return `${diffMs} ms`;
  return `${(diffMs / 1000).toFixed(2)} s`;
}

export function getCategoryBadgeClass(category: string): string {
  switch (category) {
    case "tabular":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "document":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "unsupported":
      return "bg-slate-100 text-slate-600 border-slate-200";
    default:
      return "bg-amber-50 text-amber-700 border-amber-200";
  }
}

export function getStatusBadgeClass(status: string): string {
  switch (status) {
    case "completed":
    case "discovered":
    case "active":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "completed_with_errors":
    case "missing":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "failed":
    case "error":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-blue-50 text-blue-700 border-blue-200";
  }
}