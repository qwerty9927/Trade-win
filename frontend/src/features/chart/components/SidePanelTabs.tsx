export type SidePanelTab = "watchlist" | "pnl";

type Props = {
  readonly value: SidePanelTab;
  readonly onChange: (tab: SidePanelTab) => void;
};

const TABS: readonly { readonly id: SidePanelTab; readonly label: string }[] = [
  { id: "watchlist", label: "Watchlist" },
  { id: "pnl", label: "P&L" },
];

/** Tab bar at the top of the chart's right-hand panel. */
export function SidePanelTabs({ value, onChange }: Props) {
  return (
    <div role="tablist" aria-label="Side panel" className="flex shrink-0 border-b border-line px-2">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          id={`side-tab-${tab.id}`}
          aria-selected={tab.id === value}
          aria-controls={`side-panel-${tab.id}`}
          onClick={() => onChange(tab.id)}
          className={`-mb-px border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
            tab.id === value
              ? "border-foreground text-foreground"
              : "border-transparent text-subtle hover:text-foreground"
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
