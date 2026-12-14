import { Lock, RotateCw } from "lucide-react";
import { useTr } from "../../i18n/text";
import type { ReconnectChoice } from "../../utils/autoReconnect";

/** `null` volta ao padrão de todas as contas. */
type ReconnectValue = boolean | null;

function nextValue(effective: boolean, own: ReconnectValue | undefined): ReconnectValue {
  if (own === null || own === undefined) return !effective;
  return !own;
}

export function ReconnectChip({
  name,
  choice,
  disabled = false,
  onChange,
}: {
  name: string;
  choice: ReconnectChoice;
  disabled?: boolean;
  onChange: (value: ReconnectValue) => void;
}) {
  const t = useTr();
  const { own, globalDefault, nexusForced, effective } = choice;
  const reason = nexusForced
    ? t("Nexus AutoRelaunch is on for this account, so it reconnects even with this off.")
    : own === null
      ? globalDefault
        ? t("Following the default for all accounts (on).")
        : t("Following the default for all accounts (off).")
      : effective
        ? t("Reconnects if it drops (set for this account)")
        : t("Does not reconnect if it drops (set for this account)");
  const title = `${effective ? t("Reconnect: on") : t("Reconnect: off")}. ${reason}`;
  const state =
    own === null && !nexusForced
      ? effective
        ? t("on (default)")
        : t("off (default)")
      : effective
        ? t("on")
        : t("off");
  const Icon = nexusForced ? Lock : RotateCw;

  return (
    <button
      type="button"
      aria-label={`${t("Auto-reconnect for {{name}}", { name })}: ${state}`}
      title={title}
      disabled={disabled || nexusForced}
      data-testid="reconnect-chip"
      onClick={() => onChange(nextValue(effective, own))}
      className="inline-flex items-center gap-1 h-6 shrink-0 rounded-md border theme-border bg-[var(--panel-bg)] px-1.5 text-[11.5px] transition-colors hover:bg-[var(--row-hover)] disabled:opacity-50"
    >
      <Icon
        size={11}
        strokeWidth={1.75}
        aria-hidden="true"
        className={nexusForced ? "text-amber-400" : effective ? "text-emerald-400" : "theme-muted"}
      />
      <span className={own === null && !nexusForced ? "theme-muted" : undefined}>
        {effective ? t("Reconnect: on") : t("Reconnect: off")}
      </span>
    </button>
  );
}

/** O mesmo botão para as contas marcadas (barra de lote). */
export function ReconnectBulkChip({
  count,
  globalDefault,
  disabled = false,
  onChange,
}: {
  count: number;
  globalDefault: boolean;
  disabled?: boolean;
  onChange: (value: ReconnectValue) => void;
}) {
  const t = useTr();
  const label =
    count === 1 ? t("Auto-reconnect for 1 selected") : t("Auto-reconnect for {{count}} selected", { count });
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onChange(!globalDefault)}
      className="inline-flex items-center gap-1 h-6 shrink-0 rounded-md border theme-border bg-[var(--panel-bg)] px-1.5 text-[11.5px] transition-colors hover:bg-[var(--row-hover)] disabled:opacity-50"
    >
      <RotateCw size={11} strokeWidth={1.75} aria-hidden="true" />
      {t("Reconnect")}
    </button>
  );
}
