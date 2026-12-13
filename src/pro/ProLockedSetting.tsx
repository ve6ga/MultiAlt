import type { ProFeatureCode } from "./catalog";

export function ProLockedSetting(_props: {
  feature: ProFeatureCode;
  label: string;
  description?: string;
  control?: "switch" | "field";
  suffix?: string;
  testId?: string;
}) {
  return null;
}
