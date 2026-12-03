"use client";

import { NumberInput } from "@/components/ui/NumberInput";
import {
  type PositionAccount,
  type RiskMode,
  parsePositionAccount,
} from "@/features/drawings/utils/positionMath";

type Props = {
  readonly account: PositionAccount;
  readonly onChange: (next: PositionAccount) => void;
};

type NumericField = "accountSize" | "risk" | "feeRatePct";

const RISK_MODES: readonly { readonly mode: RiskMode; readonly label: string }[] = [
  { mode: "percent", label: "%" },
  { mode: "amount", label: "$" },
];

/** Account size, risk and fee inputs that size every Long/Short Position drawing. */
export function PositionAccountFields({ account, onChange }: Props) {
  const commit = (field: NumericField, value: number): boolean => {
    const candidate = { ...account, [field]: value };
    const parsed = parsePositionAccount(candidate);
    if (parsed[field] !== value) return false;
    onChange(parsed);
    return true;
  };

  const setRiskMode = (riskMode: RiskMode) => {
    if (riskMode !== account.riskMode) onChange(parsePositionAccount({ ...account, riskMode }));
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Position sizing">
      <NumberInput
        id="position-account-size"
        label="Account"
        value={account.accountSize}
        onCommit={(n) => commit("accountSize", n)}
      />
      <NumberInput
        id="position-risk"
        label="Risk"
        value={account.risk}
        onCommit={(n) => commit("risk", n)}
      />
      <div className="flex rounded border border-line" role="group" aria-label="Risk unit">
        {RISK_MODES.map(({ mode, label }) => (
          <button
            key={mode}
            type="button"
            aria-pressed={account.riskMode === mode}
            aria-label={mode === "percent" ? "Risk as percent of account" : "Risk as amount"}
            onClick={() => setRiskMode(mode)}
            className={`min-w-6 px-1.5 py-0.5 text-[11px] ${
              account.riskMode === mode
                ? "bg-foreground text-background"
                : "text-subtle hover:bg-surface-2 hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <NumberInput
        id="position-fee-rate"
        label="Fee %"
        value={account.feeRatePct}
        onCommit={(n) => commit("feeRatePct", n)}
      />
    </div>
  );
}
