import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const SCAN_DIRS = ['apps', 'packages', 'services'];
const CODE_EXT = new Set(['.html', '.js', '.mjs', '.ts', '.tsx']);

const errors = [];
let filesScanned = 0;

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (CODE_EXT.has(path.extname(entry.name))) inspect(full);
  }
}

function inspect(filePath) {
  const rel = path.relative(ROOT_DIR, filePath);
  if (rel.endsWith('.test.mjs')) return;
  filesScanned++;
  const src = fs.readFileSync(filePath, 'utf8');

  if (filePath.endsWith('.html')) {
    const cspMatch = src.match(/http-equiv=["']Content-Security-Policy["']\s+content=["']([^"']+)["']/i);
    if (!cspMatch) {
      errors.push(`${rel}: missing Content-Security-Policy meta tag`);
    } else if (/unsafe-inline|unsafe-eval/i.test(cspMatch[1])) {
      errors.push(`${rel}: CSP must not allow unsafe-inline or unsafe-eval`);
    }
    if (/\bon[a-z]+\s*=/i.test(src)) {
      errors.push(`${rel}: inline event handler attribute forbidden`);
    }
    if (/javascript\s*:/i.test(src)) {
      errors.push(`${rel}: javascript: URL forbidden`);
    }
  } else {
    if (/\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML|dangerouslySetInnerHTML/.test(src)) {
      errors.push(`${rel}: unsafe HTML sink forbidden (use textContent/createElement)`);
    }
    if (/\b(eval|new\s+Function)\s*\(/.test(src)) {
      errors.push(`${rel}: eval / new Function forbidden`);
    }
    if (/document\.write\s*\(/.test(src)) {
      errors.push(`${rel}: document.write forbidden`);
    }
    if (/AIza[0-9A-Za-z_\-]{30,}/.test(src)) {
      errors.push(`${rel}: potential hardcoded Google API key detected`);
    }
  }
}

for (const d of SCAN_DIRS) walk(path.join(ROOT_DIR, d));

if (errors.length > 0) {
  console.error('SECURITY AUDIT FAILED:');
  for (const e of errors) console.error('  -', e);
  process.exit(1);
}

console.log(`SECURITY AUDIT PASSED: ${filesScanned} files scanned, 0 violations.`);
