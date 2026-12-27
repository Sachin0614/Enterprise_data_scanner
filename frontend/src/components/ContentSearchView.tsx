import React, { useEffect, useState } from "react";
import {
  extractSingleAsset,
  fetchSourcesLite,
  getAssetExtraction,
  runSourceExtraction,
  searchExtractedContent,
} from "../api/phase3Client";
import type {
  AssetExtractionResponse,
  ContentSearchHit,
  ExtractionRunResponse,
  SourceLite,
} from "../types/phase3";

interface ContentSearchViewProps {
  sources?: SourceLite[];
}

export const ContentSearchView: React.FC<ContentSearchViewProps> = ({
  sources: propSources,
}) => {
  const [sources, setSources] = useState<SourceLite[]>(propSources ?? []);
  const [selectedSourceId, setSelectedSourceId] = useState<string>("");
  const [category, setCategory] = useState<string>("");
  const [query, setQuery] = useState<string>("");
  const [forceReextract, setForceReextract] = useState<boolean>(false);

  const [extracting, setExtracting] = useState<boolean>(false);
  const [extractSummary, setExtractSummary] =
    useState<ExtractionRunResponse | null>(null);

  const [searching, setSearching] = useState<boolean>(false);
  const [hits, setHits] = useState<ContentSearchHit[]>([]);
  const [totalHits, setTotalHits] = useState<number>(0);
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedHit, setSelectedHit] = useState<ContentSearchHit | null>(null);
  const [previewData, setPreviewData] =
    useState<AssetExtractionResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState<boolean>(false);

  useEffect(() => {
    if (propSources && propSources.length > 0) {
      setSources(propSources);
      return;
    }
    fetchSourcesLite()
      .then((list) => setSources(list))
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Failed to load sources.");
      });
  }, [propSources]);

  const handleRunExtraction = async () => {
    if (!selectedSourceId) {
      setError("Select a specific data source first to run content extraction.");
      return;
    }
    setError(null);
    setExtracting(true);
    try {
      const result = await runSourceExtraction(selectedSourceId, {
        force_reextract: forceReextract,
      });
      setExtractSummary(result);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Extraction failed.");
    } finally {
      setExtracting(false);
    }
  };

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setError("Enter a search keyword to query indexed document content.");
      return;
    }
    setError(null);
    setSearching(true);
    setHasSearched(true);
    try {
      const res = await searchExtractedContent({
        q: trimmed,
        source_id: selectedSourceId || undefined,
        category: category || undefined,
        page: 1,
        page_size: 25,
      });
      setHits(res.items);
      setTotalHits(res.total);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Content search failed.");
    } finally {
      setSearching(false);
    }
  };

  const handleOpenPreview = async (hit: ContentSearchHit) => {
    setSelectedHit(hit);
    setLoadingPreview(true);
    setPreviewData(null);
    try {
      const data = await getAssetExtraction(hit.asset_id);
      setPreviewData(data);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to load extraction preview."
      );
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleReextractAsset = async () => {
    if (!selectedHit) return;
    setLoadingPreview(true);
    try {
      const refreshed = await extractSingleAsset(selectedHit.asset_id);
      setPreviewData(refreshed);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Asset re-extraction failed.");
    } finally {
      setLoadingPreview(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Content Extraction & Full-Text Search
            </h2>
            <p className="text-sm text-slate-500">
              Index text & tabular schemas (.pdf, .docx, .pptx, .xlsx, .csv) and
              search inside files via SQLite FTS5.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={forceReextract}
                onChange={(e) => setForceReextract(e.target.checked)}
                className="rounded border-slate-300"
              />
              Force re-extract
            </label>
            <button
              type="button"
              onClick={handleRunExtraction}
              disabled={extracting || !selectedSourceId}
              className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {extracting ? "Extracting..." : "Extract Source Content"}
            </button>
          </div>
        </div>

        <form
          onSubmit={handleSearch}
          className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12"
        >
          <select
            value={selectedSourceId}
            onChange={(e) => setSelectedSourceId(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-800 md:col-span-3"
          >
            <option value="">All Sources</option>
            {sources.map((src) => (
              <option key={src.id} value={src.id}>
                {src.name}
              </option>
            ))}
          </select>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-800 md:col-span-2"
          >
            <option value="">All Categories</option>
            <option value="document">Document</option>
            <option value="tabular">Tabular</option>
            <option value="presentation">Presentation</option>
            <option value="text">Text</option>
          </select>

          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search inside extracted files (e.g. invoice, playbook, salary)..."
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 md:col-span-5"
          />

          <button
            type="submit"
            disabled={searching}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 md:col-span-2"
          >
            {searching ? "Searching..." : "Search Content"}
          </button>
        </form>

        {extractSummary && (
          <div className="mt-4 flex flex-wrap gap-4 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-900">
            <span>
              <strong>Processed:</strong> {extractSummary.processed_count}
            </span>
            <span>
              <strong>Extracted:</strong> {extractSummary.extracted_count}
            </span>
            <span>
              <strong>Skipped:</strong> {extractSummary.skipped_count}
            </span>
            <span>
              <strong>Failed:</strong> {extractSummary.failed_count}
            </span>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-md border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700">
            {error}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">
              Search Results {hasSearched ? `(${totalHits})` : ""}
            </h3>
          </div>

          {!hasSearched ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Select a source to extract files, then enter keywords above to
              search full-text content.
            </p>
          ) : hits.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No matching extracted content found for "{query}".
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {hits.map((hit) => {
                const isSelected = selectedHit?.asset_id === hit.asset_id;
                return (
                  <button
                    key={hit.asset_id}
                    type="button"
                    onClick={() => handleOpenPreview(hit)}
                    className={`w-full py-3 px-3 text-left transition hover:bg-slate-50 ${
                      isSelected ? "rounded-md bg-indigo-50/70" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900">
                        {hit.name}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                        {hit.extension || hit.category}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {hit.source_name} &middot; {hit.relative_path}
                    </div>
                    <p className="mt-2 rounded bg-slate-50 p-2 font-mono text-xs text-slate-700">
                      {hit.snippet || "Match in filename / path"}
                    </p>
                    <div className="mt-1.5 flex gap-3 text-[11px] text-slate-500">
                      <span>{hit.word_count} words</span>
                      <span>{hit.char_count} chars</span>
                      <span>Triage: {hit.triage_status}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">
              Extraction Preview
            </h3>
            {selectedHit && (
              <button
                type="button"
                onClick={handleReextractAsset}
                disabled={loadingPreview}
                className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Re-extract
              </button>
            )}
          </div>

          {!selectedHit ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Click any search result to inspect extracted text preview and
              tabular metadata.
            </p>
          ) : loadingPreview ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Loading extraction details...
            </p>
          ) : !previewData ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No extraction record found for this asset.
            </p>
          ) : (
            <div className="space-y-4 text-sm">
              <div>
                <div className="font-semibold text-slate-900">
                  {selectedHit.name}
                </div>
                <div className="break-all text-xs text-slate-500">
                  {selectedHit.canonical_path}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-md bg-slate-50 p-3 text-xs">
                <div>
                  <span className="text-slate-500">Extractor:</span>{" "}
                  <strong className="text-slate-800">
                    {previewData.extractor_name}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Status:</span>{" "}
                  <strong className="text-slate-800">{previewData.status}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Words / Chars:</span>{" "}
                  <strong className="text-slate-800">
                    {previewData.word_count} / {previewData.char_count}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Pages / Sheets:</span>{" "}
                  <strong className="text-slate-800">
                    {previewData.page_count ?? "N/A"}
                  </strong>
                </div>
              </div>

              {previewData.error_message && (
                <div className="rounded border border-rose-200 bg-rose-50 p-2 text-xs text-rose-700">
                  {previewData.error_message}
                </div>
              )}

              {previewData.tabular_summary_json && (
                <div className="space-y-2 rounded-md border border-indigo-100 bg-indigo-50/40 p-3">
                  <div className="text-xs font-semibold text-indigo-900">
                    Tabular Summary (
                    {previewData.tabular_summary_json.format.toUpperCase()})
                  </div>
                  {previewData.tabular_summary_json.headers && (
                    <div className="text-xs text-slate-700">
                      <strong>Rows:</strong>{" "}
                      {previewData.tabular_summary_json.row_count ?? 0} &middot;{" "}
                      <strong>Columns:</strong>{" "}
                      {previewData.tabular_summary_json.column_count ?? 0}
                      <div className="mt-1 flex flex-wrap gap-1">
                        {previewData.tabular_summary_json.headers.map((col) => (
                          <span
                            key={col}
                            className="rounded bg-white px-2 py-0.5 text-[11px] border border-indigo-200"
                          >
                            {col}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {previewData.tabular_summary_json.sheets && (
                    <div className="space-y-1.5">
                      {previewData.tabular_summary_json.sheets.map((sh) => (
                        <div
                          key={sh.sheet_name}
                          className="rounded bg-white p-2 text-xs border border-indigo-100"
                        >
                          <div className="font-medium text-slate-800">
                            Sheet: {sh.sheet_name} ({sh.row_count} rows,{" "}
                            {sh.column_count} cols)
                          </div>
                          <div className="mt-1 text-[11px] text-slate-600">
                            {sh.headers.join(", ") || "No headers"}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div>
                <div className="mb-1 text-xs font-semibold text-slate-700">
                  Content Preview
                </div>
                <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-950 p-3 text-xs text-slate-100">
                  {previewData.content_preview || "(No text extracted)"}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ContentSearchView;