import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useTranslation } from "react-i18next";
import { useTr } from "../../i18n/text";
import { useStore } from "../../store";
import type { DropCategory, DropReport } from "../../types";
import { formatDuration, formatWhen } from "../../utils/sessionHistory";
import { ClearHistoryButton } from "./ClearHistoryButton";

const PERIODS = [
  { days: 1, label: "24h" },
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
] as const;

const CATEGORY_LABELS: Record<DropCategory, string> = {
  network: "Connection lost",
  kicked: "Kicked by game",
  idle: "Idle timeout",
  elsewhere: "Joined elsewhere",
  serverShutdown: "Server shut down",
  client: "Client closed / crashed",
  joinFailed: "Failed to join",
  blocked: "Blocked / restricted",
  unknown: "Unknown reason",
};

const BUCKET_COUNT = 16;

export function DropReasonsView() {
  const t = useTr();
  const store = useStore();
  const { i18n } = useTranslation();
  const [periodDays, setPeriodDays] = useState<number>(7);
  const [report, setReport] = useState<DropReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (days: number) => {
    setLoading(true);
    setError(null);
    try {
      const data = await invoke<DropReport>("get_drop_report", { periodDays: days });
      setReport(data);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(periodDays);
  }, [load, periodDays]);

  useEffect(() => {
    let active = true;
    const unlisten = listen("session-history-changed", () => {
      if (active) void load(periodDays);
    });
    return () => {
      active = false;
      void unlisten.then((fn) => fn());
    };
  }, [load, periodDays]);

  const accountsById = useMemo(
    () => new Map(store.accounts.map((a) => [a.UserID, a.Alias || a.Username])),
    [store.accounts]
  );

  const buckets = useMemo(() => {
    if (!report || report.points.length === 0) return [];
    const span = Math.max(1, report.asOf - report.since);
    const cols = Array.from({ length: BUCKET_COUNT }, () => ({ alone: 0, together: 0 }));
    for (const pt of report.points) {
      const idx = Math.min(
        BUCKET_COUNT - 1,
        Math.max(0, Math.floor(((pt.at - report.since) / span) * BUCKET_COUNT))
      );
      if (pt.together) cols[idx].together += 1;
      else cols[idx].alone += 1;
    }
    return cols;
  }, [report]);

  const maxBucket = useMemo(
    () => Math.max(1, ...buckets.map((b) => b.alone + b.together)),
    [buckets]
  );

  const dropsPerHour = useMemo(() => {
    if (!report || report.playMs <= 0) return "0.0";
    const hours = report.playMs / 3_600_000;
    return (report.total / Math.max(hours, 0.01)).toFixed(1);
  }, [report]);

  return (
    <div data-testid="drop-reasons" className="drop-report">
      <header className="drop-report-head flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="drop-report-title">{t("Drop report")}</h2>
          <p className="drop-locked-intro">
            {t("Why your accounts dropped: the reasons ranked, when it happened, and each recorded drop.")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border theme-border p-0.5 bg-[var(--panel-soft)]">
            {PERIODS.map((p) => (
              <button
                key={p.days}
                type="button"
                onClick={() => setPeriodDays(p.days)}
                className={`px-2.5 py-1 text-[12px] rounded-md transition-colors ${
                  periodDays === p.days
                    ? "bg-[var(--accent-color)] text-white font-medium"
                    : "theme-muted hover:text-[var(--ink)]"
                }`}
              >
                {t(p.label)}
              </button>
            ))}
          </div>
          <ClearHistoryButton />
        </div>
      </header>

      {loading && !report ? (
        <p className="drop-report-loading">{t("Loading...")}</p>
      ) : error ? (
        <p className="text-[12.5px] text-red-400 py-4">{error}</p>
      ) : !report || report.total === 0 ? (
        <div className="session-card p-6 text-center">
          <p className="text-[13px] font-medium text-[var(--ink)]">{t("No drops recorded in this period")}</p>
          <p className="text-[12px] theme-muted mt-1">
            {t("Disconnects, kicks, and client crashes while RBXAM is open will appear here automatically.")}
          </p>
        </div>
      ) : (
        <>
          <dl className="drop-stats">
            <div className="drop-stat">
              <dt className="drop-stat-label">{t("Drops")}</dt>
              <dd className="drop-stat-value tabular-nums">{report.total}</dd>
              <dd className="drop-stat-sub tabular-nums">
                {report.recovered > 0
                  ? t("{{count}} recovered", { count: report.recovered })
                  : t("{{count}} together", { count: report.togetherDrops })}
              </dd>
            </div>
            <div className="drop-stat">
              <dt className="drop-stat-label">{t("Accounts affected")}</dt>
              <dd className="drop-stat-value tabular-nums">
                {report.accountsDropped} / {Math.max(report.accountsPlayed, report.accountsDropped)}
              </dd>
              <dd className="drop-stat-sub">{t("accounts played")}</dd>
            </div>
            <div className="drop-stat">
              <dt className="drop-stat-label">{t("Time in game")}</dt>
              <dd className="drop-stat-value tabular-nums">{formatDuration(report.playMs)}</dd>
              <dd className="drop-stat-sub">{t("total across accounts")}</dd>
            </div>
            <div className="drop-stat">
              <dt className="drop-stat-label">{t("Drops per hour in game")}</dt>
              <dd className="drop-stat-value tabular-nums">{dropsPerHour}</dd>
              <dd className="drop-stat-sub">
                {report.lowMemoryDrops > 0
                  ? t("{{count}} low-memory", { count: report.lowMemoryDrops })
                  : t("average rate")}
              </dd>
            </div>
          </dl>

          <div className="drop-report-grid">
            <section className="session-card drop-card">
              <div className="drop-card-head">
                <h3 className="drop-card-title">{t("Top reasons")}</h3>
                <div className="drop-legend">
                  <span className="drop-legend-item">
                    <span className="drop-legend-swatch drop-legend-together" />
                    {t("With other accounts")}
                  </span>
                  <span className="drop-legend-item">
                    <span className="drop-legend-swatch drop-legend-alone" />
                    {t("Alone")}
                  </span>
                </div>
              </div>
              <ol className="drop-rank">
                {report.categories.map((row) => {
                  const share = Math.round((row.count / Math.max(1, report.total)) * 100);
                  const togetherPct = row.count > 0 ? Math.round((row.together / row.count) * 100) : 0;
                  const topCode = row.codes[0]?.code;
                  return (
                    <li key={row.category} className="drop-rank-item">
                      <div className="drop-rank-row">
                        <span className="drop-rank-label">
                          <span className="truncate">
                            {t(CATEGORY_LABELS[row.category] ?? row.category)}
                            {topCode ? ` (${topCode})` : ""}
                          </span>
                        </span>
                        <span className="drop-rank-track">
                          <span className="drop-rank-fill" style={{ width: `${Math.max(4, share)}%` }}>
                            {togetherPct > 0 && (
                              <span className="drop-rank-together" style={{ width: `${togetherPct}%` }} />
                            )}
                          </span>
                        </span>
                        <span className="drop-rank-num tabular-nums">
                          <span className="drop-rank-count">{row.count}</span>
                          <span className="drop-rank-share">{share}%</span>
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>

            <section className="session-card drop-card">
              <div className="drop-card-head">
                <h3 className="drop-card-title">{t("When they dropped")}</h3>
              </div>
              <div className="drop-hist">
                <div className="drop-hist-plot">
                  <span className="drop-hist-grid" style={{ bottom: "50%" }} />
                  <div className="drop-hist-bars">
                    {buckets.map((col, idx) => {
                      const totalCol = col.alone + col.together;
                      return (
                        <span key={idx} className="drop-hist-col" title={`${totalCol}`}>
                          {totalCol > 0 && (
                            <span
                              className="drop-hist-stack"
                              style={{ height: `${(totalCol / maxBucket) * 100}%` }}
                            >
                              {col.alone > 0 && <span className="drop-hist-alone" style={{ flexGrow: col.alone }} />}
                              {col.together > 0 && (
                                <span className="drop-hist-together" style={{ flexGrow: col.together }} />
                              )}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>
          </div>

          <section className="drop-table-block">
            <div className="drop-table-head">
              <h3 className="drop-card-title">{t("Each drop")}</h3>
            </div>
            <table className="drop-table">
              <thead>
                <tr>
                  <th scope="col" className="drop-col-when">{t("When")}</th>
                  <th scope="col" className="drop-col-account">{t("Account")}</th>
                  <th scope="col" className="drop-col-reason">{t("Reason")}</th>
                  <th scope="col" className="drop-col-code">{t("Code")}</th>
                  <th scope="col" className="drop-col-game">{t("Game")}</th>
                  <th scope="col" className="drop-col-ingame">{t("In game")}</th>
                  <th scope="col" className="drop-col-after">{t("After")}</th>
                </tr>
              </thead>
              <tbody>
                {report.recent.map((item, idx) => (
                  <tr key={`${item.userId}-${item.at}-${idx}`} className="drop-table-row">
                    <td className="drop-col-when tabular-nums">
                      {formatWhen(item.at, report.asOf, t, i18n.language)}
                    </td>
                    <td className="drop-col-account">
                      {accountsById.get(item.userId) ?? `#${item.userId}`}
                    </td>
                    <td className="drop-col-reason">
                      {item.message || t(CATEGORY_LABELS[item.category] ?? item.category)}
                    </td>
                    <td className="drop-col-code tabular-nums">{item.code ?? "—"}</td>
                    <td className="drop-col-game tabular-nums">{item.placeId ?? "—"}</td>
                    <td className="drop-col-ingame tabular-nums">{formatDuration(item.inGameMs)}</td>
                    <td className="drop-col-after">{item.recovery ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
