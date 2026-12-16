import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import {
  computeAssetLoadingSummary,
  formatMegabytes,
  type AssetLoadStatus,
  type AssetProgressItem,
} from '../engine/r2Characters';
import { DockablePanel } from './DockablePanel';

interface LoadingStatusOverlayProps {
  items: AssetProgressItem[];
  expanded: boolean;
  zenCollapsedSeq?: { collapsed: boolean; seq: number } | null;
  onToggleExpanded: () => void;
  onRetryAsset: (id: string) => void;
  onRetryAllFailed: () => void;
}

function formatStatusLabel(status: AssetLoadStatus, progress: number): string {
  switch (status) {
    case 'queued':
      return 'Queued';
    case 'downloading':
      return `${Math.round(progress * 100)}%`;
    case 'parsing':
      return 'Preparing';
    case 'ready':
      return 'Ready';
    case 'error':
      return 'Failed';
  }
}

export function LoadingStatusOverlay({
  items,
  expanded,
  zenCollapsedSeq = null,
  onToggleExpanded,
  onRetryAsset,
  onRetryAllFailed,
}: LoadingStatusOverlayProps) {
  const summary = computeAssetLoadingSummary(items);
  const overallPct = Math.round(summary.overallProgress * 100);

  return (
    <section
      aria-label="Squad Asset Streaming Status"
      data-testid="loading-status-overlay"
      className="fixed top-[146px] right-4 sm:right-5 z-10 pointer-events-none w-[308px] sm:w-[336px]"
    >
      <DockablePanel
        panelId="r2-assets"
        title={summary.allReady ? 'Squad Assets Ready' : 'R2 Squad Assets'}
        accentClassName="text-sky-300"
        forceCollapsedSignal={zenCollapsedSeq}
        headerExtra={
          <span data-testid="loading-overall-pct" className="font-mono-tabular text-[10px] text-sky-300">
            {summary.readyCount}/{summary.totalAssets} · {overallPct}%
          </span>
        }
        className="w-full"
      >
        {/* Compact Summary Row */}
        <div className="px-3.5 py-2 flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-slate-300">
              <progress
                value={overallPct}
                max={100}
                aria-label="Overall R2 GLB loading progress"
                className="flex-1 h-1.5 rounded overflow-hidden accent-sky-400 bg-white/10"
              />
              <span className="shrink-0">
                {formatMegabytes(summary.loadedBytes)} / {formatMegabytes(summary.totalBytes)}
              </span>
            </div>
          </div>

          <button
            type="button"
            data-testid="toggle-loading-drawer"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleExpanded();
            }}
            aria-expanded={expanded}
            aria-label={expanded ? 'Collapse asset list' : 'Expand asset list'}
            className="w-7 h-7 rounded border border-white/10 bg-white/5 hover:bg-white/15 flex items-center justify-center text-slate-200 transition-colors cursor-pointer shrink-0"
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Expandable Per-File Progress Rows */}
        {expanded && (
          <div className="px-3.5 pb-3 pt-2 border-t border-white/10">
            {summary.errorCount > 0 && (
              <div className="mb-2 flex items-center justify-between text-[11px] text-rose-300">
                <span>{summary.errorCount} asset download failed</span>
                <button
                  type="button"
                  onClick={onRetryAllFailed}
                  className="px-2 py-0.5 rounded bg-rose-700/80 hover:bg-rose-600 text-white font-medium flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Retry Failed</span>
                </button>
              </div>
            )}

            <ul
              data-testid="loading-asset-list"
              className="space-y-2 max-h-[252px] overflow-y-auto pr-1"
            >
              {items.map((item) => {
                const pct = item.status === 'ready' ? 100 : Math.round(item.progress * 100);
                const statusText = formatStatusLabel(item.status, item.progress);
                const isReady = item.status === 'ready';
                const isError = item.status === 'error';

                return (
                  <li
                    key={item.id}
                    data-testid={`asset-row-${item.filename}`}
                    className="text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-slate-200">
                        {item.label}{' '}
                        <span className="text-slate-400 font-normal">
                          ({item.kind === 'character' ? 'Unit' : 'Anim'})
                        </span>
                      </span>
                      <div className="flex items-center gap-1.5 font-mono-tabular shrink-0">
                        <span className="text-slate-400">
                          {formatMegabytes(item.loadedBytes)}/{formatMegabytes(item.totalBytes)}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span
                          className={
                            isReady
                              ? 'text-emerald-300 font-semibold'
                              : isError
                                ? 'text-rose-300 font-semibold'
                                : item.status === 'downloading' || item.status === 'parsing'
                                  ? 'text-sky-300 font-semibold'
                                  : 'text-slate-400'
                          }
                        >
                          {statusText}
                        </span>
                        {isError && (
                          <button
                            type="button"
                            onClick={() => onRetryAsset(item.id)}
                            aria-label={`Retry ${item.filename}`}
                            className="ml-1 px-1.5 py-0.5 rounded bg-rose-700 hover:bg-rose-600 text-white text-[10px] cursor-pointer"
                          >
                            Retry
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-1 h-1 w-full rounded bg-white/10 overflow-hidden">
                      <div
                        className={`h-full transition-[width] duration-150 ${
                          isReady
                            ? 'bg-emerald-400'
                            : isError
                              ? 'bg-rose-500'
                              : 'bg-sky-400'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {isError && item.error && (
                      <p
                        data-testid={`asset-error-${item.filename}`}
                        title={item.error}
                        className="mt-1 text-[10px] text-rose-300/90 truncate"
                      >
                        {item.error}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </DockablePanel>
    </section>
  );
}
