import { Toggle } from "../ui/Toggle";
import { NumberField } from "../ui/NumberField";
import { useEffect, useMemo, useState } from "react";
import { SectionLabel } from "../ui/SectionLabel";
import { useTr } from "../../i18n/text";
import { type UseSettingsReturn } from "../../hooks/useSettings";
import { useStore } from "../../store";
import { Divider } from "../ui/Divider";
import { MovedToWindowManagement } from "../window-management/MovedToWindowManagement";
import { SettingsChip, SettingsPane } from "./settingsLayout";
import { type OptimizationProfileId, type ProfileOption } from "./optimization/profileKeys";
import { OptimizationProfileSection, OptimizationProfilesControls } from "./optimization/OptimizationProfiles";

// A lista oficial do Roblox e os padrões prontos moram em utils/fastFlagPresets.ts.
export { WINDOWS_FASTFLAG_ALLOWLIST } from "../../utils/fastFlagPresets";

/** Settings › Optimization: os perfis de launch e, no Windows, "While you play". */
export function OptimizationTab({ s }: { s: UseSettingsReturn }) {
  const t = useTr();
  const isWindows = useStore().platformCapabilities?.os === "windows";
  const bottingEnabled = s.getBool("General", "BottingEnabled");
  // Perfil compartilhado é o padrão: só "false" gravado separa main e alts.
  const sharedProfile = s.get("General", "BottingUseSharedClientProfile", "true") !== "false";
  // So existem 2o e 3o perfil quando Auto Rejoin esta ligado com perfis
  // separados; caso contrario so "Normal" existe. Perfis separados vieram do
  // projeto original: gratis nas duas builds (14/11/2026). Antes disso as 3
  // secoes eram montadas de uma vez (67 controles, 6357px de scroll) — agora
  // so a escolhida monta.
  const profiles: ProfileOption[] = useMemo(() => {
    const list: ProfileOption[] = [{ id: "Normal", label: t("Normal") }];
    if (bottingEnabled && !sharedProfile) {
      list.push(
        { id: "BottingPlayer", label: t("Auto Rejoin Main") },
        { id: "BottingBot", label: t("Auto Rejoin Alt") }
      );
    }
    return list;
  }, [bottingEnabled, sharedProfile, t]);

  const [selectedProfile, setSelectedProfile] = useState<OptimizationProfileId>("Normal");

  // Se Auto Rejoin for desligado (ou voltar a perfil compartilhado) enquanto um
  // perfil de bot esta selecionado, essa secao deixa de existir — cai de
  // volta em Normal em vez de nao renderizar nada.
  useEffect(() => {
    if (!profiles.some((p) => p.id === selectedProfile)) {
      setSelectedProfile("Normal");
    }
  }, [profiles, selectedProfile]);

  const activeProfile = profiles.find((p) => p.id === selectedProfile) ?? profiles[0];

  return (
    <SettingsPane>
      {/* Tamanho de janela e grade foram para a página Window management
          (14/11/2026); o aviso fica para quem os procurava aqui. */}
      <MovedToWindowManagement what={t("Window size and grid")} />
      {/* Vale na hora: fica acima dos perfis (que valem no próximo launch),
          para não separar o seletor de perfil das opções dele. PRO
          (13/11/2026): na build grátis, as mesmas opções no lugar, travadas. */}
      {isWindows ? (
        <>
          <ResourceLimitsSection s={s} />
          <Divider />
        </>
      ) : null}

      {/* Perfis de otimização: grátis (vieram do projeto original). */}
      <OptimizationProfilesControls
        s={s}
        isWindows={isWindows}
        bottingEnabled={bottingEnabled}
        sharedProfile={sharedProfile}
        profiles={profiles}
        activeProfileId={activeProfile.id}
        onSelectProfile={setSelectedProfile}
      />
      <Divider />
      <OptimizationProfileSection s={s} profile={activeProfile.id} isWindows={isWindows} />
    </SettingsPane>
  );
}

/**
 * Build grátis: "While you play" é PRO. A seção continua no lugar com cada
 * opção visível e travada (regra B do dono, 14/11/2026) — o selo e o upgrade,
 * nada da função. As opções seguem as mesmas condições da tela PRO (volume ao
 * vivo e teto de memória dependem do binário).
 */
function ResourceLimitsSection({ s }: { s: UseSettingsReturn }) {
  const t = useTr();
  const memCeiling = Number(s.get("Optimization", "MemoryCeilingMb", "0")) || 0;
  const cpuCap = Number(s.get("Optimization", "CpuCapPercent", "0")) || 0;
  return (
    <>
      <SectionLabel aside={<SettingsChip tone="ok">{t("Applies right away")}</SettingsChip>}>
        {t("OS Resource Limits")}
      </SectionLabel>
      <NumberField
        label={t("Per-client RAM ceiling")}
        description={t("Trims unused RAM pages (K32EmptyWorkingSet) whenever a tracked Roblox client exceeds this limit. Set 0 to monitor only.")}
        value={memCeiling}
        min={0}
        max={32768}
        step={128}
        suffix="MB"
        onChange={(v) => void s.set("Optimization", "MemoryCeilingMb", String(Math.max(0, Math.round(v))))}
      />
      <NumberField
        label={t("Per-client CPU cap")}
        description={t("Applies a Windows Job Object hard CPU rate cap to every tracked Roblox client. Set 0 for uncapped.")}
        value={cpuCap}
        min={0}
        max={100}
        step={5}
        suffix="%"
        onChange={(v) => void s.set("Optimization", "CpuCapPercent", String(Math.min(100, Math.max(0, Math.round(v)))))}
      />
      <Toggle
        label={t("Free memory from background windows")}
        description={t("Automatically trims unused RAM on Roblox windows you are not currently focused on.")}
        checked={s.getBool("Optimization", "FollowFocus")}
        onChange={(v) => s.setBool("Optimization", "FollowFocus", v)}
      />
    </>
  );
}
