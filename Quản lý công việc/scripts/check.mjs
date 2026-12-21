import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const moduleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(moduleRoot, 'src');
const jsDir = path.join(srcDir, 'js');

// 1. Check JS syntax for every script in src/js
const jsFiles = readdirSync(jsDir).filter((file) => file.endsWith('.js'));
for (const file of jsFiles) {
  const fullPath = path.join(jsDir, file);
  execFileSync(process.execPath, ['--check', fullPath], { stdio: 'inherit' });
}

// 2. Verify all local href/src references in src/index.html exist
const indexPath = path.join(srcDir, 'index.html');
const html = readFileSync(indexPath, 'utf8');
const refRegex = /\b(?:src|href)=["']([^"']+)["']/gi;
const missingRefs = [];

for (const match of html.matchAll(refRegex)) {
  const rawRef = match[1].trim();
  if (
    !rawRef ||
    rawRef.startsWith('#') ||
    rawRef.startsWith('/') ||
    rawRef.startsWith('http://') ||
    rawRef.startsWith('https://') ||
    rawRef.startsWith('data:') ||
    rawRef.startsWith('mailto:')
  ) {
    continue;
  }
  const cleanRef = rawRef.split('?')[0].split('#')[0];
  const resolved = path.resolve(srcDir, cleanRef);
  if (!existsSync(resolved)) {
    missingRefs.push(rawRef);
  }
}

if (missingRefs.length > 0) {
  throw new Error(`Missing local asset references in src/index.html: ${missingRefs.join(', ')}`);
}

// 3. Validate JSON files in src/ and gas/
const manifestPath = path.join(srcDir, 'site.webmanifest');
if (existsSync(manifestPath)) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  for (const icon of manifest.icons || []) {
    if (icon.src && !existsSync(path.resolve(srcDir, icon.src))) {
      throw new Error(`Missing manifest icon: ${icon.src}`);
    }
  }
}

const appsScriptPath = path.join(moduleRoot, 'gas', 'appsscript.json');
if (existsSync(appsScriptPath)) {
  JSON.parse(readFileSync(appsScriptPath, 'utf8'));
}

console.log(`Checked ${jsFiles.length} JS modules and local assets in ${srcDir}`);
