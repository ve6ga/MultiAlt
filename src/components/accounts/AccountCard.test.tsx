import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../../store", async () => (await import("../../test-utils/renderWithStore")).storeModuleMock());
vi.mock("@tauri-apps/api/core", async () => (await import("../../test-utils/tauriMocks")).tauriCoreMock());
vi.mock("@tauri-apps/api/event", async () => (await import("../../test-utils/tauriMocks")).tauriEventMock());

import { AccountList } from "./AccountList";
import { nextTryClock } from "../../utils/autoReconnect";
import { defaultSettings, makeAccount, setStore } from "../../test-utils/renderWithStore";
import { invokeMock, resetTauriMocks, setInvokeMap } from "../../test-utils/tauriMocks";
import { clearGameIdentityCache } from "../../hooks/useGameIdentity";
import { clearRobuxCache } from "../../hooks/useAccountRobux";
import { clearRootPlaceCache } from "../../hooks/useRootPlace";
import type { AutoReconnectEntry, ClientHealth, ClosedClient, CurrentSession, LastPlace } from "../../types";
import type { StoreValue } from "../../store";

/**
 * Tela de contas do redesign (12/11/2026): a grade é o padrão, cada card diz o
 * estado só com o que o app sabe, e o Play de cada conta entra no jogo pelo
 * caminho de launch de sempre (ou mostra a janela / abre a Choose Game).
 */

const BLOX = 6516141723;
const PETS = 8737899170;
/** "Life Sentence (New Player)": sub-place para onde o jogo teleporta quem entra. */
const LIFE_SUB = 112593144270962;
/** O raiz do Life Sentence (o place em que dá para entrar). */
const LIFE_ROOT = 13083893317;

const ACCOUNTS = [
  makeAccount({ UserID: 1, Username: "alpha", Group: "Main" }),
  makeAccount({ UserID: 2, Username: "bravo", Group: "Main" }),
  makeAccount({ UserID: 3, Username: "charlie", Group: "Main" }),
  makeAccount({ UserID: 4, Username: "delta", Group: "Main" }),
];

const GAMES: Record<number, string> = {
  [BLOX]: "Blox Fruits",
  [PETS]: "Pet Simulator 99",
  [LIFE_SUB]: "Life Sentence (New Player)",
  [LIFE_ROOT]: "Life Sentence",
};

/** `resolve_root_place` do backend: cada place é o raiz de si, menos o sub-place. */
const ROOTS: Record<number, number | null> = { [LIFE_SUB]: LIFE_ROOT };

function health(overrides: Partial<ClientHealth> = {}): ClientHealth {
  return { pid: 1, logFound: true, drop: null, inGame: true, ...overrides };
}

function renderList({
  sessions = [],
  lastPlaces = [],
  view,
  columns,
  roots = ROOTS,
  overrides = {},
}: {
  sessions?: CurrentSession[];
  lastPlaces?: LastPlace[];
  view?: "list" | "cards";
  columns?: string;
  /** Place → raiz; `null` = a pergunta falhou. Ausente = o place é o raiz. */
  roots?: Record<number, number | null>;
  overrides?: Partial<StoreValue>;
} = {}) {
  setInvokeMap({
    get_current_sessions: () => sessions,
    get_last_places: () => lastPlaces,
    resolve_root_place: (args: Record<string, unknown> | undefined) => {
      const placeId = Number(args?.placeId);
      return placeId in roots ? roots[placeId] : placeId;
    },
    get_robux: (args: Record<string, unknown> | undefined) => ({ 1: 1240, 2: 85 })[Number(args?.userId)] ?? 0,
    batched_get_game_info: (args: Record<string, unknown> | undefined) => ({
      placeId: Number(args?.placeId),
      universeId: 1,
      name: GAMES[Number(args?.placeId)] ?? null,
      iconUrl: null,
    }),
  });
  const settings = defaultSettings();
  if (view) settings.General.AccountListView = view;
  if (columns !== undefined) settings.General.AccountListColumns = columns;
  const store = setStore({ accounts: ACCOUNTS, settings, ...overrides });
  render(<AccountList />);
  return store;
}

function card(userId: number): HTMLElement {
  const el = document.querySelector(`[data-account-row='true'][data-user-id='${userId}']`);
  if (!el) throw new Error(`account ${userId} not rendered`);
  return el as HTMLElement;
}

function playButton(userId: number): HTMLElement {
  return within(card(userId)).getByTestId(`account-play-${userId}`);
}

beforeEach(() => {
  resetTauriMocks();
  clearGameIdentityCache();
  clearRobuxCache();
  clearRootPlaceCache();
});
afterEach(cleanup);

describe("Accounts grid — the default view", () => {
  it("draws cards for someone who never chose a view", () => {
    renderList();
    expect(card(1)).toHaveAttribute("data-variant", "card");
    expect(document.querySelector("[data-tour='accounts-list']")).toHaveAttribute("data-view", "grid");
  });

  it("an account in game shows the game and the time in it, with the green ring", async () => {
    renderList({
      sessions: [{ userId: 1, placeId: BLOX, jobId: "j", sinceMs: Date.now() - 134 * 60_000, privateServer: false }],
      overrides: { launchedByProgram: new Set([1]), clientHealth: new Map([[1, health()]]) },
    });
    const live = await within(card(1)).findByTestId("account-live-1");
    expect(live).toHaveAttribute("data-state", "ingame");
    expect(await within(live).findByText("Blox Fruits")).toBeInTheDocument();
    expect(within(live).getByText("2h 14m")).toBeInTheDocument();
    expect(card(1)).toHaveAttribute("data-ingame", "true");
    expect(card(1).querySelector("[data-ring='ingame']")).not.toBeNull();
  });

  /**
   * Revisão do redesign (13/11/2026): numa linha só com o foguete e o tempo,
   * o nome do jogo virava "Pet Simulator …" a 1440 px. O jogo ganha a linha.
   */
  it("gives the game its own line, the time the line below and the rocket a badge on the avatar", async () => {
    renderList({
      sessions: [{ userId: 1, placeId: BLOX, jobId: "j", sinceMs: Date.now() - 134 * 60_000, privateServer: false }],
      overrides: { launchedByProgram: new Set([1]), clientHealth: new Map([[1, health()]]) },
    });
    const live = await within(card(1)).findByTestId("account-live-1");
    const game = await within(live).findByText("Blox Fruits");
    const time = within(live).getByText("2h 14m");
    expect(game.parentElement).not.toContainElement(time);
    expect(within(live).queryByLabelText("Launched by MultiAlt")).toBeNull();
    expect(within(card(1)).getByLabelText("Launched by MultiAlt")).toHaveAttribute("data-status", "launched");
  });

  it("reconnecting counts down to the next try and says the attempt", () => {
    const entry: AutoReconnectEntry = {
      userId: 2,
      phase: "waiting",
      attempt: 2,
      nextAttemptAtMs: Date.now() + 12_000,
      reason: null,
      error: null,
      drop: { kind: "disconnected", reason: "connectionLost", code: 277, message: null, sinceMs: 1 },
    };
    renderList({ overrides: { autoReconnect: [entry] } });
    const live = within(card(2)).getByTestId("account-live-2");
    expect(live).toHaveAttribute("data-state", "reconnecting");
    expect(within(live).getByText(/^Reconnecting in 1[12]s$/)).toBeInTheDocument();
    expect(within(live).getByText("Attempt 2")).toBeInTheDocument();
  });

  // Sem teto de tentativas (ideia 55): a espera chega a 15 min e aparece como horário.
  it("a long wait shows the time of the next try, with no attempt cap", () => {
    const at = Date.now() + 14 * 60_000;
    const entry: AutoReconnectEntry = {
      userId: 2,
      phase: "waiting",
      attempt: 12,
      nextAttemptAtMs: at,
      reason: null,
      error: null,
      drop: { kind: "disconnected", reason: "connectionLost", code: 277, message: null, sinceMs: 1 },
    };
    renderList({ overrides: { autoReconnect: [entry] } });
    const live = within(card(2)).getByTestId("account-live-2");
    expect(within(live).getByText(`Reconnecting at ${nextTryClock(at)}`)).toBeInTheDocument();
    expect(within(live).getByText("Attempt 12")).toBeInTheDocument();
    expect(live.textContent).not.toMatch(/\d+\/\d+/);
  });

  it("an idle account says the human check left open, a dead session, or when it was last used", () => {
    const accounts = [
      makeAccount({ UserID: 1, Username: "alpha", HumanCheckAt: "2026-11-01T00:00:00Z" }),
      makeAccount({ UserID: 2, Username: "bravo", Valid: false }),
      makeAccount({ UserID: 3, Username: "charlie", LastUse: new Date(Date.now() - 11 * 86_400_000).toISOString() }),
    ];
    renderList({ overrides: { accounts } });
    expect(within(card(1)).getByText("Human check")).toBeInTheDocument();
    expect(within(card(2)).getByText("Invalid session", { selector: "span" })).toBeInTheDocument();
    expect(within(card(3)).getByText("11d ago")).toBeInTheDocument();
  });

  it("an account online by Roblox presence says so, with when it last played", () => {
    renderList({
      overrides: {
        accounts: [makeAccount({ UserID: 1, Username: "alpha", LastUse: new Date(Date.now() - 3 * 3_600_000).toISOString() })],
        presenceByUserId: new Map([[1, 1]]),
      },
    });
    expect(within(card(1)).getByText("Online")).toBeInTheDocument();
    expect(within(card(1)).getByText("played 3h ago")).toBeInTheDocument();
  });

  it("the group header counts who is in game and who is reconnecting", async () => {
    renderList({
      sessions: [{ userId: 1, placeId: BLOX, jobId: "j", sinceMs: Date.now() - 60_000, privateServer: false }],
      overrides: {
        launchedByProgram: new Set([1]),
        clientHealth: new Map([[1, health()]]),
        presenceByUserId: new Map([[3, 2]]),
        autoReconnect: [
          {
            userId: 2,
            phase: "launching",
            attempt: 1,
            nextAttemptAtMs: null,
            reason: null,
            error: null,
            drop: { kind: "crashed", reason: null, code: null, message: null, sinceMs: 1 },
          },
        ],
      },
    });
    const header = document.querySelector("[data-group-header='true']") as HTMLElement;
    expect(await within(header).findByText("2 in game")).toBeInTheDocument();
    expect(within(header).getByText("1 reconnecting")).toBeInTheDocument();
    expect(within(header).queryByText(/banned/)).not.toBeInTheDocument();
  });

  it("a collapsed group shows a stack of its avatars", () => {
    renderList({ overrides: { collapsedGroups: new Set(["Main"]) } });
    const header = document.querySelector("[data-group-header='true']") as HTMLElement;
    expect(header.querySelectorAll(".acct-stack .acct-ph")).toHaveLength(4);
  });
});

describe("Play — launches the Roblox desktop app directly by default", () => {
  it("launches the Roblox desktop app (placeId 0) when clicking Play on a card", async () => {
    const store = renderList({});
    await userEvent.click(playButton(3));
    expect(store.joinServer).toHaveBeenCalledWith(3, { placeId: "0", jobId: "" });
  });

  it("launches the Roblox desktop app from the list row Play pill too", async () => {
    const store = renderList({ view: "list" });
    await userEvent.click(playButton(3));
    expect(store.joinServer).toHaveBeenCalledWith(3, { placeId: "0", jobId: "" });
  });
});
