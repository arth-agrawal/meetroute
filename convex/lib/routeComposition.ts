import { getConfig } from "../lib/config";

/**
 * Experimental mixed-mode route composition (Phase 2).
 * Disabled by default — never invent legs when flag is off.
 */
export function canComposeMixedMode(): boolean {
  return getConfig().enableExperimentalMixedMode;
}

export function composeMixedModeRoute(): null {
  if (!canComposeMixedMode()) return null;
  // Future: bike taxi → transit hub → transit → walk
  return null;
}
