import type { ReactNode } from "react";
import { useTr } from "../../../i18n/text";
import { FAST_FLAG_PRESET_CARDS, type FastFlagPresetCard } from "../../../utils/fastFlagPresets";

/**
 * Os cartões dos padrões prontos de FastFlags (Settings › Optimization ›
 * Graphics): nome e descrição de cada um, nas duas builds. `action` é o que vai
 * no canto do cartão — na PRO o "+" (src/pro/FastFlagPresetTilesPro.tsx), na
 * grátis o cadeado que abre o upgrade.
 */
export function FastFlagPresetTiles({ action }: { action?: (card: FastFlagPresetCard) => ReactNode }) {
  const t = useTr();
  return (
    <div className="set-tiles">
      {FAST_FLAG_PRESET_CARDS.map((card) => (
        <div key={card.id} data-testid={`fastflag-preset-${card.id}`} className="set-tile">
          <div className="set-tile-head">
            <span className="set-tile-title">{t(card.name)}</span>
            {action ? action(card) : null}
          </div>
          <p className="set-tile-hint">{t(card.description)}</p>
        </div>
      ))}
    </div>
  );
}

/**
 * A build grátis (`fastflag_presets` é PRO desde 14/11/2026): os três cartões
 * no lugar, com nome e descrição, mas o "+" vira um cadeado e embaixo vai o
 * "Unlock with PRO". Nada aqui lê ou grava o JSON do perfil: as chaves que a
 * pessoa já tinha (inclusive as que vieram de um padrão) ficam como estão, e os
 * menus "Or pick each one" continuam grátis.
 */
export function LockedFastFlagPresetTiles() {
  return null;
}
