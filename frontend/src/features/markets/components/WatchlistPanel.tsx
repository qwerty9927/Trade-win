"use client";

import { memo, useEffect, useState } from "react";

import { ChangeBadge } from "@/components/ui/ChangeBadge";
import { WatchlistAddSymbolPopover } from "@/features/markets/components/WatchlistAddSymbolPopover";
import { useWatchlistsStore } from "@/features/markets/hooks/useWatchlistsStore";
import {
  MAX_WATCHLIST_NAME_LEN,
  groupByQuote,
  hasSymbolInList,
} from "@/features/markets/utils/watchlist";
import { fetchStats } from "@/lib/api/browserClient";
import { formatPrice } from "@/lib/utils/format";
import type { Market, MarketStats } from "@/types/market";

/** Stats are fetched per row, so cap the rows to stay well inside the provider's rate limit. */
const MAX_PRICED_ROWS = 20;

type Props = {
  readonly current: string;
  readonly markets: readonly Market[];
  readonly marketsError?: string | null;
  readonly onSelect: (symbol: string) => void;
};

function useRowStats(symbols: readonly string[]): ReadonlyMap<string, MarketStats> {
  const [stats, setStats] = useState<ReadonlyMap<string, MarketStats>>(new Map());
  const key = symbols.slice(0, MAX_PRICED_ROWS).join(",");
  useEffect(() => {
    const controller = new AbortController();
    const wanted = key === "" ? [] : key.split(",");
    Promise.all(
      wanted.map((symbol) =>
        fetchStats(symbol, controller.signal).then(
          (s) => [symbol, s] as const,
          () => null,
        ),
      ),
    ).then((rows) => {
      if (!controller.signal.aborted) setStats(new Map(rows.filter((row) => row !== null)));
    });
    return () => controller.abort();
  }, [key]);
  return stats;
}

/** Right-hand watchlist: CRUD management and rows grouped by quote currency with live 24h stats. */
export const WatchlistPanel = memo(function WatchlistPanel({ current, markets, marketsError = null, onSelect }: Props) {
  const store = useWatchlistsStore();
  const [isCreating, setIsCreating] = useState(false);
  const [createName, setCreateName] = useState("");
  const [includeCurrent, setIncludeCurrent] = useState(true);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [isAddPairOpen, setIsAddPairOpen] = useState(false);

  const active = store.activeWatchlist;
  const groups = groupByQuote(active?.symbols ?? []);
  const stats = useRowStats(groups.flatMap((g) => g.symbols));
  const increments = new Map(markets.map((m) => [m.id, m.price_increment]));
  const currentInActive = active ? hasSymbolInList(active.symbols, current) : false;
  const confirmingDelete = active !== null && confirmingDeleteId === active.id;

  const handleCreateSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const initialSymbols = includeCurrent ? [current] : [];
    const created = await store.create(createName, initialSymbols);
    if (created) {
      setCreateName("");
      setIsCreating(false);
    }
  };

  const handleRenameSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!active) return;
    if (renameDraft.trim() === active.name) {
      setIsRenaming(false);
      return;
    }
    const updated = await store.rename(active.id, renameDraft);
    if (updated) setIsRenaming(false);
  };

  const handleConfirmDelete = async () => {
    if (!active) return;
    const deleted = await store.remove(active.id);
    if (deleted) setConfirmingDeleteId(null);
  };

  return (
    <section aria-label="Watchlist" className="min-h-0 flex-1 overflow-y-auto">
      <header className="flex items-center justify-between gap-1 px-3 py-2">
        {isRenaming && active ? (
          <form onSubmit={(e) => void handleRenameSubmit(e)} className="flex min-w-0 flex-1 items-center gap-1">
            <input
              type="text"
              autoFocus
              maxLength={MAX_WATCHLIST_NAME_LEN}
              value={renameDraft}
              disabled={store.saving}
              onChange={(e) => setRenameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setIsRenaming(false);
              }}
              aria-label="Rename watchlist"
              className="min-w-0 flex-1 rounded border border-line bg-background px-1.5 py-0.5 text-xs font-semibold outline-none focus:border-foreground"
            />
            <button
              type="submit"
              disabled={store.saving}
              className="rounded bg-foreground px-1.5 py-0.5 text-[10px] font-medium text-background disabled:opacity-50"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setIsRenaming(false)}
              className="rounded px-1 py-0.5 text-[10px] text-muted hover:text-foreground"
            >
              Cancel
            </button>
          </form>
        ) : (
          <>
            {store.watchlists.length > 1 ? (
              <select
                aria-label="Watchlist"
                value={active?.id ?? ""}
                onChange={(event) => {
                  store.selectWatchlist(event.target.value);
                  setConfirmingDeleteId(null);
                  setIsRenaming(false);
                }}
                className="min-w-0 flex-1 truncate bg-transparent text-sm font-semibold outline-none"
              >
                {store.watchlists.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            ) : (
              <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
                {active?.name ?? "Watchlist"}
              </h2>
            )}

            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                disabled={store.saving}
                onClick={() => {
                  store.clearError();
                  setIsRenaming(false);
                  setConfirmingDeleteId(null);
                  setIncludeCurrent(true);
                  setIsCreating((prev) => !prev);
                }}
                aria-label="New watchlist"
                title="New watchlist"
                data-testid="watchlist-create-button"
                className="flex h-6 w-6 items-center justify-center rounded text-sm text-subtle hover:bg-surface-2 hover:text-foreground disabled:opacity-40"
              >
                +
              </button>
              {active && (
                <>
                  <button
                    type="button"
                    disabled={store.saving}
                    onClick={() => {
                      store.clearError();
                      setIsCreating(false);
                      setConfirmingDeleteId(null);
                      setRenameDraft(active.name);
                      setIsRenaming(true);
                    }}
                    aria-label="Rename watchlist"
                    title="Rename watchlist"
                    data-testid="watchlist-rename-button"
                    className="flex h-6 w-6 items-center justify-center rounded text-subtle hover:bg-surface-2 hover:text-foreground disabled:opacity-40"
                  >
                    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                      <path d="M11.5 2.5 13.5 4.5 5 13H3v-2z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    disabled={store.saving}
                    onClick={() => {
                      store.clearError();
                      setIsCreating(false);
                      setIsRenaming(false);
                      setConfirmingDeleteId((prev) => (prev === active.id ? null : active.id));
                    }}
                    aria-label="Delete watchlist"
                    title="Delete watchlist"
                    data-testid="watchlist-delete-button"
                    className="flex h-6 w-6 items-center justify-center rounded text-subtle hover:bg-down-soft hover:text-down-text disabled:opacity-40"
                  >
                    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                      <path d="M2.5 4.5h11M6 4.5V3h4v1.5M4.5 4.5l.6 8.5a.8.8 0 0 0 .8.7h4.2a.8.8 0 0 0 .8-.7l.6-8.5" />
                    </svg>
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </header>

      {store.error && (
        <div
          role="alert"
          className="mx-3 mb-2 flex items-center justify-between gap-2 rounded border border-down bg-down-soft px-2 py-1 text-[11px] text-down-text"
        >
          <span className="min-w-0 truncate">{store.error}</span>
          <button
            type="button"
            onClick={store.clearError}
            aria-label="Dismiss watchlist error"
            className="shrink-0 font-semibold hover:underline"
          >
            ×
          </button>
        </div>
      )}

      {isCreating && (
        <form
          onSubmit={(e) => void handleCreateSubmit(e)}
          data-testid="watchlist-create-form"
          className="mx-3 mb-2 flex flex-col gap-2 rounded-md border border-line bg-background p-2 text-xs"
        >
          <input
            type="text"
            autoFocus
            maxLength={MAX_WATCHLIST_NAME_LEN}
            value={createName}
            disabled={store.saving}
            onChange={(e) => setCreateName(e.target.value)}
            placeholder="Watchlist name…"
            aria-label="Watchlist name"
            className="w-full rounded border border-line bg-surface px-2 py-1 text-xs outline-none focus:border-foreground"
          />
          <label className="flex items-center gap-1.5 text-[11px] text-subtle">
            <input
              type="checkbox"
              checked={includeCurrent}
              onChange={(e) => setIncludeCurrent(e.target.checked)}
              className="h-3.5 w-3.5 accent-foreground"
            />
            <span>Include {current}</span>
          </label>
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              disabled={store.saving}
              onClick={() => {
                setIsCreating(false);
                setCreateName("");
              }}
              className="rounded border border-line px-2 py-1 text-[11px] text-subtle hover:bg-surface-2 hover:text-foreground"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={store.saving || createName.trim().length === 0}
              className="rounded bg-foreground px-2 py-1 text-[11px] font-medium text-background disabled:opacity-40"
            >
              Create
            </button>
          </div>
        </form>
      )}

      {confirmingDelete && active && (
        <div
          data-testid="watchlist-delete-confirm"
          className="mx-3 mb-2 flex items-center justify-between gap-2 rounded-md border border-down bg-down-soft px-2.5 py-1.5 text-[11px]"
        >
          <span className="truncate text-down-text">Delete “{active.name}”?</span>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={store.saving}
              onClick={() => setConfirmingDeleteId(null)}
              className="rounded border border-line bg-background px-2 py-0.5 text-subtle hover:text-foreground"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={store.saving}
              onClick={() => void handleConfirmDelete()}
              data-testid="watchlist-confirm-delete"
              className="rounded bg-down px-2 py-0.5 font-medium text-white disabled:opacity-50"
            >
              Confirm
            </button>
          </div>
        </div>
      )}

      {active && (
        <div className="mb-2 flex items-center gap-1.5 px-3">
          <button
            type="button"
            disabled={store.saving}
            onClick={() => setIsAddPairOpen(true)}
            data-testid="watchlist-add-pair-button"
            className="rounded border border-line bg-background px-2 py-1 text-[11px] font-medium text-subtle hover:bg-surface-2 hover:text-foreground disabled:opacity-40"
          >
            + Add pair
          </button>
          {!currentInActive && (
            <button
              type="button"
              disabled={store.saving}
              onClick={() => void store.addSymbol(active.id, current)}
              aria-label={`Add ${current} to ${active.name}`}
              data-testid="watchlist-add-current-button"
              className="rounded border border-line bg-background px-2 py-1 font-mono text-[11px] text-foreground hover:bg-surface-2 disabled:opacity-40"
            >
              + {current}
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-[1fr_auto_4.5rem_1.25rem] gap-x-2 px-3 text-[10px] text-muted">
        <span>Symbol</span>
        <span className="text-right">Last</span>
        <span className="text-right">24h</span>
        <span aria-hidden />
      </div>

      {store.loading && <p className="px-3 py-4 text-xs text-muted">Loading watchlists…</p>}

      {!store.loading && !store.error && store.watchlists.length === 0 && !isCreating && (
        <div className="mx-3 mt-3 rounded-md border border-dashed border-line bg-background/60 p-3 text-xs">
          <p className="font-medium text-foreground">Create your first watchlist</p>
          <p className="mt-1 text-[11px] text-muted">
            Track pairs across USD, EUR, or USDC and jump between charts in one click.
          </p>
          <button
            type="button"
            onClick={() => {
              store.clearError();
              setIncludeCurrent(true);
              setIsCreating(true);
            }}
            data-testid="watchlist-empty-create-button"
            className="mt-2.5 rounded bg-foreground px-2.5 py-1 text-[11px] font-medium text-background hover:opacity-90"
          >
            + Create watchlist
          </button>
        </div>
      )}

      {!store.loading && active && groups.length === 0 && (
        <p className="px-3 py-4 text-xs text-muted">
          No pairs in “{active.name}” yet. Use “+ Add pair” or “+ {current}” above.
        </p>
      )}

      {active &&
        groups.map((group) => (
          <div key={group.quote} className="mt-2">
            <p className="px-3 py-1 text-[10px] tracking-wider text-muted uppercase">
              Crypto · {group.quote}
            </p>
            {group.symbols.map((symbol) => {
              const row = stats.get(symbol);
              return (
                <div
                  key={symbol}
                  className={`group flex items-center pr-1.5 hover:bg-surface-2 ${
                    symbol === current ? "bg-surface-3" : ""
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelect(symbol)}
                    aria-current={symbol === current}
                    className="grid min-w-0 flex-1 grid-cols-[1fr_auto_4.5rem] items-center gap-x-2 py-1.5 pl-3 text-left text-xs"
                  >
                    <span className="truncate font-medium">{symbol}</span>
                    <span className="font-mono tabular-nums">
                      {row ? formatPrice(row.last, increments.get(symbol)) : "—"}
                    </span>
                    <span className="text-right">
                      {row && <ChangeBadge percent={row.change_percent} />}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={store.saving}
                    onClick={() => void store.removeSymbol(active.id, symbol)}
                    aria-label={`Remove ${symbol} from ${active.name}`}
                    title={`Remove ${symbol}`}
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs text-muted opacity-0 transition-opacity hover:bg-down-soft hover:text-down-text focus:opacity-100 group-hover:opacity-100 disabled:opacity-30"
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        ))}

      {isAddPairOpen && active && (
        <WatchlistAddSymbolPopover
          watchlistName={active.name}
          watchlistSymbols={active.symbols}
          markets={markets}
          marketsError={marketsError}
          saving={store.saving}
          onToggleSymbol={(symbol, isListed) => {
            if (isListed) {
              void store.removeSymbol(active.id, symbol);
            } else {
              void store.addSymbol(active.id, symbol);
            }
          }}
          onClose={() => setIsAddPairOpen(false)}
        />
      )}
    </section>
  );
});
