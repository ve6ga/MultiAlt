import { useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { AppWindow, Loader2, Play, RotateCw } from "lucide-react";
import { useTr } from "../../i18n/text";
import { usePlayAccount } from "../../hooks/usePlayAccount";
import { Tooltip } from "../ui/Tooltip";
import type { PlayAction } from "../../utils/accountStatus";

export function PlayButton({
  userId,
  displayName,
  shape,
  className = "",
}: {
  userId: number;
  displayName: string;
  shape: "round" | "pill";
  className?: string;
}) {
  const t = useTr();
  const { action, play } = usePlayAccount(userId);
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);

  const busy = action.kind === "busy" || running;
  const label = playLabel(action, displayName, t);
  const pillText = action.kind === "focus" ? t("Show window") : action.kind === "retry" ? t("Try now") : t("Play");
  const Icon = busy ? Loader2 : action.kind === "focus" ? AppWindow : action.kind === "retry" ? RotateCw : Play;

  async function run(event: MouseEvent | KeyboardEvent) {
    event.stopPropagation();
    if (busy || runningRef.current) return;
    runningRef.current = true;
    setRunning(true);
    try {
      await play();
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }

  return (
    <Tooltip content={label} anchor="contents">
      <button
        type="button"
        data-testid={`account-play-${userId}`}
        data-action={action.kind}
        aria-label={label}
        disabled={busy}
        aria-busy={busy || undefined}
        onClick={run}
        onKeyDown={(event) => event.stopPropagation()}
        onMouseDown={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        className={`${shape === "round" ? "acct-play-round" : "acct-play-pill"} ${className}`}
      >
        <Icon
          aria-hidden="true"
          size={shape === "round" ? 14 : 12}
          strokeWidth={2.4}
          className={busy ? "animate-spin motion-reduce:animate-none" : action.kind === "focus" || action.kind === "retry" ? "" : "acct-play-glyph"}
        />
        {shape === "pill" && <span>{pillText}</span>}
      </button>
    </Tooltip>
  );
}

function playLabel(action: PlayAction, name: string, t: ReturnType<typeof useTr>): string {
  switch (action.kind) {
    case "busy":
      return t("{{name}} is already opening", { name });
    case "focus":
      return t("Show {{name}}'s game window", { name });
    case "retry":
      return t("Reconnect {{name}} now", { name });
    default:
      return t("Open Roblox app as {{name}}", { name });
  }
}
