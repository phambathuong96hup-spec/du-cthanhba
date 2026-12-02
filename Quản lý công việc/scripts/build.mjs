import { cp, mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const moduleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(moduleRoot, 'src');
const distDir = path.join(moduleRoot, 'dist');

async function exists(targetPath) {
  try {
    await stat(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function build() {
  if (!(await exists(srcDir))) {
    throw new Error(`Missing source directory: ${srcDir}`);
  }

  await rm(distDir, { recursive: true, force: true });
  await mkdir(distDir, { recursive: true });
  await cp(srcDir, distDir, { recursive: true });

  console.log(`Built quan-ly-cong-viec into ${distDir}`);
}

build().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
