/**
 * Block the whole app on compromised devices (rooted / jailbroken / Developer options /
 * mockable / hooks). Native checks run only in EAS / dev-client binaries; Expo Go uses
 * a Metro stub that always passes (same pattern as expo-observe).
 */
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import JailMonkey from 'jail-monkey';
import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';

export type DeviceBlockKind =
  'emulator' | 'rooted' | 'jailbroken' | 'hooks' | 'developer' | 'adb' | 'mock';

/** Copy + graphic cue for the full-screen block — never a native alert. */
export type DeviceBlockReason = {
  kind: DeviceBlockKind;
  /** Short witty line. */
  headline: string;
  /** Calm how-to, one or two sentences. */
  detail: string;
};

function isExpoGo() {
  return Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
}

type NativeGuard = {
  isDevelopmentSettingsMode?: () => Promise<unknown> | unknown;
  AdbEnabled?: (() => unknown) | boolean;
};

/** True when Developer options are on, false when a reader proved they are off, null when none could answer. */
async function developerOptionsOn(): Promise<boolean | null> {
  const reads: Array<() => Promise<unknown> | unknown> = [];
  const add = (mod: NativeGuard | null | undefined) => {
    if (!mod) return;
    if (typeof mod.isDevelopmentSettingsMode === 'function') {
      const read = mod.isDevelopmentSettingsMode.bind(mod);
      reads.push(() => read());
    }
    if (typeof mod.AdbEnabled === 'function') {
      const read = mod.AdbEnabled.bind(mod);
      reads.push(() => read());
    } else if (typeof mod.AdbEnabled === 'boolean') {
      const on = mod.AdbEnabled;
      reads.push(() => on);
    }
  };
  add(NativeModules.JailMonkey as NativeGuard | undefined);
  try {
    add(TurboModuleRegistry.get('JailMonkey') as NativeGuard | null);
  } catch {
    // This binary has no turbo module.
  }
  add(JailMonkey as NativeGuard);
  if (!reads.length) return null;
  let provedOff = false;
  for (const read of reads) {
    try {
      const value = await read();
      if (value === true || value === 1) return true;
      if (value === false || value === 0) provedOff = true;
    } catch {
      // This reader could not see the setting.
    }
  }
  return provedOff ? false : null;
}

let reviewAccount = false;

/** The signed-in profile. Field GPS uses it so a review login is not stopped for Developer options. */
export function setReviewAccount(on: boolean) {
  reviewAccount = on;
}

export function isReviewAccount() {
  return reviewAccount;
}

/**
 * Returns a structured block reason when the device must not run AriForce, or `null` if OK.
 * A review login may pass Developer options and USB debugging. Emulator, root, and hooks stay
 * blocked for everyone. Safe to call on resume.
 */
export async function probeDeviceIntegrity(review = false): Promise<DeviceBlockReason | null> {
  if (isExpoGo()) return null;

  if (!Device.isDevice && !__DEV__) {
    return {
      kind: 'emulator',
      headline: 'Nice try, virtual world',
      detail:
        'AriForce only runs on a real phone out in the field. Install the company build on your handset.',
    };
  }

  if (JailMonkey.isJailBroken()) {
    if (Platform.OS === 'ios') {
      return {
        kind: 'jailbroken',
        headline: 'This iPhone’s a little too free',
        detail: 'Jailbroken devices can’t use AriForce. Restore iOS, then open the app again.',
      };
    }
    return {
      kind: 'rooted',
      headline: 'Root access? We’re sitting this one out',
      detail: 'AriForce won’t run on a rooted phone. Use a stock device from the company fleet.',
    };
  }

  if (JailMonkey.hookDetected()) {
    return {
      kind: 'hooks',
      headline: 'Something’s tinkering under the hood',
      detail:
        'Apps that can fake GPS or modify AriForce were found. Remove them, then tap Check again.',
    };
  }

  if (!review && Platform.OS === 'android') {
    const developerOn = await developerOptionsOn();
    if (developerOn !== false) {
      return {
        kind: 'developer',
        headline: 'Developer mode is still on',
        detail:
          'Turn off Developer options in Settings → System, then tap Check again. Field work stays honest this way.',
      };
    }
  }

  // Android canMockLocation scans every installed app for ACCESS_MOCK_LOCATION and
  // false-positives when "Select mock location app" is empty. Real spoofed fixes are
  // rejected in getFix via the OS mocked flag. iOS only flags a live simulated location.
  if (Platform.OS === 'ios' && JailMonkey.canMockLocation()) {
    return {
      kind: 'mock',
      headline: 'That pin looks a little staged',
      detail: 'A simulated location was detected. Turn it off, then tap Check again.',
    };
  }

  return null;
}

/** Throws when the device is blocked — second gate before GPS capture. */
export async function assertFieldDeviceIntegrity(review = isReviewAccount()): Promise<void> {
  const reason = await probeDeviceIntegrity(review);
  if (reason) throw new Error(`${reason.headline}. ${reason.detail}`);
}
