import { useTr } from "../../i18n/text";
import { useEffect, useState } from "react";
import { useStore } from "../../store";
import { invoke } from "@tauri-apps/api/core";
import { useTranslation } from "react-i18next";
import { ChevronDown, Gamepad2, History, Users, X } from "lucide-react";
import { useGameIdentity } from "../../hooks/useGameIdentity";
import { useGameSessions } from "../../hooks/useGameSessions";
import type { GameSession } from "../../types";
import { formatDuration, formatWhen } from "../../utils/sessionHistory";
import { accountCountLabel, liveDurationMs, visibleSessions } from "../../utils/gameSessions";
import { ClearHistoryButton } from "./ClearHistoryButton";

function GameSessionDetails({ session, now }: { session: GameSession; asOf: number; now: number }) {
  const t = useTr();
  const store = useStore();
  const { i18n } = useTranslation();
  const accountsById = new Map(store.accounts.map((a) => [a.UserID, a]));

  if (!session.accounts || session.accounts.length === 0) {
    return (
      <div className="px-4 py-2 text-[12px] theme-muted border-t theme-border">
        {t("No per-account details recorded for this session.")}
      </div>
    );
  }

  return (
    <div className="border-t theme-border bg-black/20 px-4 py-2">
      <ul className="divide-y divide-[var(--border-subtle)]">
        {session.accounts.map((acc) => {
          const known = accountsById.get(acc.userId);
          const displayName = known ? (known.Alias || known.Username) : `#${acc.userId}`;
          const ms = acc.leftAt === null ? Math.max(acc.playMs, now - acc.joinedAt) : acc.playMs;
          const serverShort = acc.servers.length > 0 ? acc.servers[acc.servers.length - 1].slice(0, 8) : null;
          return (
            <li key={`${acc.userId}-${acc.joinedAt}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-1.5 text-[12px]">
              <span className="font-medium text-[var(--ink)] min-w-[120px] truncate">{displayName}</span>
              <span className="theme-muted tabular-nums">
                {formatWhen(acc.joinedAt, now, t, i18n.language)}
                {acc.leftAt ? ` – ${formatWhen(acc.leftAt, now, t, i18n.language)}` : ` · ${t("In game")}`}
              </span>
              <span className="tabular-nums font-medium text-[var(--ink)]">{formatDuration(ms)}</span>
              {acc.drops > 0 && (
                <span className="text-red-400 tabular-nums">
                  {acc.drops === 1 ? t("1 drop") : t("{{count}} drops", { count: acc.drops })}
                </span>
              )}
              {acc.rejoins > 0 && (
                <span className="text-emerald-400 tabular-nums">
                  {acc.rejoins === 1 ? t("1 rejoin") : t("{{count}} rejoins", { count: acc.rejoins })}
                </span>
              )}
              {acc.region && <span className="theme-muted">{acc.region}</span>}
              {serverShort && <span className="theme-muted font-mono text-[11px] ms-auto">{serverShort}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Quanto o "Undo" do X fica oferecido (o mesmo tempo da remoção de contas). */
const UNDO_TOAST_MS = 10_000;

/**
 * Histórico de sessões de jogo da página Session (pedido do dono, 14/11/2026):
 * cada linha é uma ida ao jogo — quando, qual jogo, quantas contas e quanto
 * tempo. Na PRO a linha abre e mostra cada conta; na grátis só a última
 * sessão aparece, em resumo, e embaixo dela a lista inteira borrada com o
 * caminho do upgrade (SessionHistoryLocked, dados de mentira). O X apaga um registro
 * (com "Undo" no toast) e "Clear history" zera o histórico inteiro depois de
 * confirmar — nas duas builds. Mora na aba History da página Session (antes
 * ficava embaixo do "In game", recolhível). Ver docs/features/history.md.
 */
export function SessionHistorySection() {
  const t = useTr();
  const store = useStore();
  const { page } = useGameSessions(true);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [now, setNow] = useState(() => Date.now());

  const sessions = visibleSessions(page?.sessions ?? [], hidden);
  const anyOngoing = sessions.some((s) => s.ongoing);
  const full = page?.full !== false;
  const total = page ? Math.max(0, page.total - hidden.size) : 0;

  // O tempo da sessão em jogo anda sozinho (um relógio de 1 s só com uma em jogo).
  useEffect(() => {
    if (!anyOngoing) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [anyOngoing]);

  // A lista nova já não tem o que foi apagado: o esconderijo local pode esvaziar.
  useEffect(() => {
    setHidden(new Set());
  }, [page]);

  const toggleOpen = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const unhide = (id: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });

  const deleteSession = async (session: GameSession) => {
    setHidden((prev) => new Set(prev).add(session.id));
    try {
      const batchId = await invoke<number | null>("delete_game_session", { id: session.id });
      // Nada saiu (a sessão voltou a ficar em jogo, ou já tinha ido): a linha volta.
      if (batchId === null || batchId === undefined) {
        unhide(session.id);
        return;
      }
      store.addToast(t("Session deleted"), "info", {
        durationMs: UNDO_TOAST_MS,
        action: {
          label: t("Undo"),
          run: () => {
            invoke<boolean>("undo_delete_game_session", { batchId }).catch(() =>
              store.addToast(t("Could not restore the session"), "error")
            );
          },
        },
      });
    } catch {
      unhide(session.id);
      store.addToast(t("Could not delete the session"), "error");
    }
  };

  return (
    <section data-testid="session-history" className="session-box">
      <header className="sess-head">
        <h2 className="sess-title min-w-0">
          <History size={13} strokeWidth={1.75} aria-hidden="true" />
          {t("Game sessions")}
        </h2>
        {full && total > 0 && (
          <span className="sess-count">
            <span aria-hidden="true">{total}</span>
            <span className="sr-only">
              {total === 1 ? t("1 saved session") : t("{{count}} saved sessions", { count: total })}
            </span>
          </span>
        )}
        {!full && page && <span className="sess-head-note">{t("Your last game session")}</span>}
        {total > 0 && (
          <span className="ms-auto shrink-0">
            <ClearHistoryButton />
          </span>
        )}
      </header>

      <div className="py-1">
        {page === null ? (
          <p className="px-3 py-3 text-[12px] theme-muted">{t("Loading...")}</p>
        ) : sessions.length === 0 ? (
          <p data-testid="session-history-empty" className="px-3 py-3 text-[12.5px] leading-[1.5] theme-muted">
            {t("No game sessions yet. Games your accounts play while RBXAM is open show up here.")}
          </p>
        ) : (
          <ul>
            {sessions.map((session) => (
              <SessionRow
                key={session.id}
                session={session}
                now={now}
                expandable={full}
                expanded={full && open.has(session.id)}
                onToggle={() => toggleOpen(session.id)}
                onDelete={() => void deleteSession(session)}
              >
                {full && open.has(session.id) && page && (
                  <GameSessionDetails session={session} asOf={page.asOf} now={now} />
                )}
              </SessionRow>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function SessionRow({
  session,
  now,
  expandable,
  expanded,
  onToggle,
  onDelete,
  children,
}: {
  session: GameSession;
  now: number;
  expandable: boolean;
  expanded: boolean;
  onToggle: () => void;
  onDelete: () => void;
  children?: React.ReactNode;
}) {
  const t = useTr();
  const { i18n } = useTranslation();
  const identity = useGameIdentity(session.placeId, session.accounts[0]?.userId ?? null);
  const gameName =
    session.placeId === null ? t("Unknown game") : identity?.name ?? t("Place {{placeId}}", { placeId: session.placeId });
  const when = formatWhen(session.startedAt, now, t, i18n.language);
  const duration = formatDuration(liveDurationMs(session, now));

  const icon = identity?.iconUrl ? (
    <img src={identity.iconUrl} alt="" className="shrink-0 w-7 h-7 rounded-md object-cover" />
  ) : (
    <span
      aria-hidden="true"
      className="shrink-0 w-7 h-7 rounded-md bg-[var(--panel-soft)] flex items-center justify-center theme-muted"
    >
      <Gamepad2 size={14} strokeWidth={1.6} />
    </span>
  );

  const summary = (
    <>
      {expandable && (
        <ChevronDown
          size={13}
          strokeWidth={1.75}
          aria-hidden="true"
          className={`shrink-0 theme-muted transition-transform motion-reduce:transition-none ${expanded ? "" : "-rotate-90"}`}
        />
      )}
      {icon}
      <span className="flex-1 min-w-0">
        <span className="block truncate text-[13px] font-semibold text-[var(--ink)]" title={gameName}>
          {gameName}
        </span>
        <span className="block truncate text-[12px] theme-muted tabular-nums">
          {when}
          {session.ongoing && (
            <span className="ms-2 inline-flex items-center gap-1 text-[var(--status-ingame-ink)]">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--status-ingame)]" />
              {t("Playing now")}
            </span>
          )}
        </span>
      </span>
      <span
        className="shrink-0 inline-flex items-center gap-1 text-[12px] theme-muted tabular-nums"
        title={accountCountLabel(session.accountCount, t)}
      >
        <Users size={12} strokeWidth={1.75} aria-hidden="true" />
        <span aria-hidden="true">{session.accountCount}</span>
        <span className="sr-only">{accountCountLabel(session.accountCount, t)}</span>
      </span>
      <span className="w-[64px] shrink-0 text-end text-[12.5px] font-semibold text-[var(--ink)] tabular-nums">
        {duration}
      </span>
    </>
  );

  return (
    <li data-testid={`session-history-row-${session.id}`} className="session-history-row">
      <div className="flex items-center gap-1 pe-2">
        {expandable ? (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={onToggle}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-3 py-2 text-start hover:bg-[var(--row-hover)]"
          >
            {summary}
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2">{summary}</div>
        )}
        {/* Sessão em jogo não se apaga (o backend recusaria). */}
        <button
          type="button"
          onClick={onDelete}
          disabled={session.ongoing}
          aria-label={t("Delete this session")}
          title={session.ongoing ? t("This session is still in game") : t("Delete this session")}
          data-testid={`session-history-delete-${session.id}`}
          className="session-history-delete shrink-0 inline-flex h-7 w-7 items-center justify-center rounded-md theme-muted hover:bg-[var(--row-hover)] hover:text-[var(--status-invalid-ink)] disabled:invisible"
        >
          <X size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      {children}
    </li>
  );
}
