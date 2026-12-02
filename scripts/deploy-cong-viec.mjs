import { cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = path.join(repoRoot, 'Quản lý công việc', 'dist');
const targetDir = path.join(repoRoot, 'public', 'webapp', 'quan-ly-cong-viec');

async function exists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

async function deploy() {
  if (!(await exists(sourceDir))) {
    throw new Error(`Missing build output: ${sourceDir}. Run npm run build:cong-viec first.`);
  }

  await rm(targetDir, { recursive: true, force: true });
  await mkdir(targetDir, { recursive: true });

  const sourceEntries = await readdir(sourceDir);
  let replaced = 0;
  for (const entry of sourceEntries) {
    const sourcePath = path.join(sourceDir, entry);
    const targetPath = path.resolve(targetDir, entry);
    if (!targetPath.startsWith(targetDir + path.sep)) {
      throw new Error(`Refusing to write outside deploy target: ${targetPath}`);
    }
    await cp(sourcePath, targetPath, { recursive: true });
    replaced += 1;
  }

  console.log(`Deployed cong-viec build from ${sourceDir} to ${targetDir} (${replaced} entries).`);
}

deploy().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
