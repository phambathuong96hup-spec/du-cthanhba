import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const moduleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const useDist = process.argv.includes('--dist');
const rootDir = path.join(moduleRoot, useDist ? 'dist' : 'src');
const port = Number(process.env.PORT || (useDist ? 4174 : 5174));
const basePrefix = '/du-cthanhba/webapp/quan-ly-cong-viec';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function resolveRequestPath(rawUrl) {
  let pathname = (rawUrl || '/').split('?')[0];
  if (pathname.startsWith(basePrefix)) {
    pathname = pathname.slice(basePrefix.length) || '/';
  }
  if (pathname === '/' || pathname === '') {
    pathname = '/index.html';
  }
  const safeRelative = path.normalize(pathname).replace(/^([/\\])+/, '');
  const fullPath = path.resolve(rootDir, safeRelative);
  if (!fullPath.startsWith(rootDir + path.sep) && fullPath !== rootDir) {
    return null;
  }
  return fullPath;
}

const server = http.createServer(async (req, res) => {
  const targetPath = resolveRequestPath(req.url);
  if (!targetPath) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  try {
    let filePath = targetPath;
    const info = await stat(filePath);
    if (info.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const data = await readFile(filePath);
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
});

server.listen(port, '0.0.0.0', () => {
  const label = useDist ? 'preview (dist)' : 'dev (src)';
  console.log(`Quản lý công việc [${label}] running at:`);
  console.log(`  - http://localhost:${port}/`);
  console.log(`  - http://localhost:${port}${basePrefix}/`);
});
