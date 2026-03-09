const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const electronDir = path.resolve(__dirname, '..', 'node_modules', 'electron');
const pathFile = path.join(electronDir, 'path.txt');

if (!fs.existsSync(electronDir)) {
  console.log('[postinstall] electron package not found, skipping binary verification.');
  process.exit(0);
}

const resolveExecutablePath = () => {
  if (!fs.existsSync(pathFile)) {
    return null;
  }

  const relativePath = fs.readFileSync(pathFile, 'utf8').trim();
  if (!relativePath) {
    return null;
  }

  return path.join(electronDir, 'dist', relativePath);
};

const currentExecutable = resolveExecutablePath();
if (currentExecutable && fs.existsSync(currentExecutable)) {
  console.log('[postinstall] electron binary verified.');
  process.exit(0);
}

const env = {
  ...process.env,
  ELECTRON_MIRROR: process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/'
};

console.log(`[postinstall] electron binary missing, reinstalling from ${env.ELECTRON_MIRROR}`);
const result = spawnSync(process.execPath, ['install.js'], {
  cwd: electronDir,
  env,
  stdio: 'inherit'
});

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

const nextExecutable = resolveExecutablePath();
if (!nextExecutable || !fs.existsSync(nextExecutable)) {
  console.error('[postinstall] electron install finished but binary is still missing.');
  process.exit(1);
}

console.log('[postinstall] electron binary restored.');
