// Icons, opening screen and the store settings, applied to the freshly made Android or iPhone project.
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const os = process.argv[2]; const sh = (c) => execSync(c, { stdio: 'inherit' });
mkdirSync('assets', { recursive: true }); copyFileSync('brand/logo-1024.png', 'assets/icon-only.png'); copyFileSync('brand/foreground.png', 'assets/icon-foreground.png');
copyFileSync('brand/background.png', 'assets/icon-background.png'); copyFileSync('brand/splash.png', 'assets/splash.png'); copyFileSync('brand/splash.png', 'assets/splash-dark.png');
sh(`npx capacitor-assets generate --${os}`);
if (os === 'ios') {
  const p = 'ios/App/App/Info.plist'; let s = readFileSync(p, 'utf8');
  // only standard https encryption is used, so Apple does not ask about it at every upload
  if (!s.includes('ITSAppUsesNonExemptEncryption')) s = s.replace(/<\/dict>\s*<\/plist>/, '\t<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>\n</dict>\n</plist>');
  writeFileSync(p, s);
} else if (!existsSync('android/app/src/main/AndroidManifest.xml')) throw new Error('No Android project');
