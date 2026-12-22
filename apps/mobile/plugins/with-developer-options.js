/* eslint-disable @typescript-eslint/no-require-imports -- config plugins load as CommonJS */
/**
 * Developer options must be visible to the JS gate on the next native build.
 * JailMonkey only reads Settings.Global.DEVELOPMENT_SETTINGS_ENABLED. Several
 * phones keep that at 0 while Developer options are on, and store the same
 * switch under Settings.Secure. An unreadable switch is treated as on.
 */
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const TAG = 'ariforce-developer-options';

const METHOD = `    public static void isDevelopmentSettingsMode(Promise p) {
        // @generated begin ${TAG}
        try {
            android.content.ContentResolver cr = context.getContentResolver();
            boolean on = false;
            boolean read = false;
            String[] names = new String[] {
                android.provider.Settings.Global.DEVELOPMENT_SETTINGS_ENABLED,
                "adb_enabled",
                "adb_wifi_enabled"
            };
            for (String name : names) {
                boolean[] saw = new boolean[] { false };
                boolean[] hit = new boolean[] { false };
                readDeveloperFlag(cr, name, saw, hit);
                if (saw[0]) read = true;
                if (hit[0]) on = true;
            }
            p.resolve(on || !read);
        } catch (Throwable t) {
            p.resolve(true);
        }
        // @generated end ${TAG}
    }

    private static void readDeveloperFlag(
            android.content.ContentResolver cr, String name, boolean[] saw, boolean[] hit) {
        consider(cr, name, saw, hit, true);
        consider(cr, name, saw, hit, false);
    }

    private static void consider(
            android.content.ContentResolver cr,
            String name,
            boolean[] saw,
            boolean[] hit,
            boolean global) {
        try {
            int value = global
                ? android.provider.Settings.Global.getInt(cr, name)
                : android.provider.Settings.Secure.getInt(cr, name);
            saw[0] = true;
            if (value == 1) hit[0] = true;
        } catch (android.provider.Settings.SettingNotFoundException e) {
            saw[0] = true;
        } catch (Throwable ignored) {
        }
        if (global) return;
        try {
            int value = android.provider.Settings.System.getInt(cr, name);
            saw[0] = true;
            if (value == 1) hit[0] = true;
        } catch (android.provider.Settings.SettingNotFoundException e) {
            saw[0] = true;
        } catch (Throwable ignored) {
        }
    }
`;

function findImpl(root) {
  const hits = [];
  const starts = [
    path.join(root, 'node_modules', 'jail-monkey'),
    path.join(root, 'node_modules', '.pnpm'),
  ];
  const walk = (dir, depth) => {
    if (depth > 14 || !fs.existsSync(dir)) return;
    let names;
    try {
      names = fs.readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      const child = path.join(dir, name);
      if (
        name === 'JailMonkeyModuleImpl.java' &&
        child.includes(`${path.sep}jail-monkey${path.sep}`)
      ) {
        hits.push(child);
        continue;
      }
      let stat;
      try {
        stat = fs.statSync(child);
      } catch {
        continue;
      }
      if (stat.isDirectory() && name !== '.bin') walk(child, depth + 1);
    }
  };
  for (const start of starts) walk(start, 0);
  return hits;
}

function patch(src) {
  if (src.includes(`@generated begin ${TAG}`)) return src;
  const method = /public static void isDevelopmentSettingsMode\(Promise p\) \{[\s\S]*?\n {4}\}/;
  if (!method.test(src)) throw new Error(`[${TAG}] isDevelopmentSettingsMode not found`);
  return src.replace(method, METHOD.trim());
}

function withDeveloperOptions(config) {
  return withDangerousMod(config, [
    'android',
    (cfg) => {
      const files = findImpl(cfg.modRequest.projectRoot);
      if (!files.length) throw new Error(`[${TAG}] JailMonkeyModuleImpl.java not found`);
      for (const file of files) fs.writeFileSync(file, patch(fs.readFileSync(file, 'utf8')));
      return cfg;
    },
  ]);
}

module.exports = withDeveloperOptions;
module.exports.patch = patch;
module.exports.METHOD = METHOD;
