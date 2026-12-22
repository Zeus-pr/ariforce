import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

type ExpoGlobal = { expo?: { getViewConfig?: (module: string, view?: string) => unknown } };

function hasNativeView(moduleName: string, viewName: string) {
  try {
    if (requireOptionalNativeModule(moduleName) == null) return false;
    const g = globalThis as unknown as ExpoGlobal;
    return g.expo?.getViewConfig?.(moduleName, viewName) != null;
  } catch {
    return false;
  }
}

type GlassMod = typeof import('expo-glass-effect');

export type GlassKit = {
  GlassView: GlassMod['GlassView'];
  GlassContainer: GlassMod['GlassContainer'];
};

let cached: GlassKit | null | undefined;

/** Real UIGlassEffect, or null when this binary or OS cannot draw it. */
export function getGlassKit(): GlassKit | null {
  if (cached !== undefined) return cached;
  cached = null;
  if (Platform.OS !== 'ios' || !hasNativeView('ExpoGlassEffect', 'GlassView')) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-glass-effect') as GlassMod;
    if (!mod.isLiquidGlassAvailable() || !mod.isGlassEffectAPIAvailable()) return cached;
    cached = { GlassView: mod.GlassView, GlassContainer: mod.GlassContainer };
  } catch {
    cached = null;
  }
  return cached;
}
