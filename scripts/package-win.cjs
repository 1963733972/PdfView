const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '..');
const packageJsonPath = path.join(rootDir, 'package.json');
const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));

const outDir = path.join(rootDir, 'out');
const electronDir = path.join(rootDir, 'node_modules', 'electron');
const electronDistDir = path.join(electronDir, 'dist');
const releaseDir = path.join(rootDir, 'release');

const sanitizeFileName = (value) => {
  const normalized = String(value || '')
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '')
    .trim();

  return normalized || 'PdfView';
};

const productName = sanitizeFileName(packageJson.productName || packageJson.name);
const appFolderName = `${productName}-win-unpacked`;
const targetDir = path.join(releaseDir, appFolderName);
const resourcesAppDir = path.join(targetDir, 'resources', 'app');
const electronExePath = path.join(electronDistDir, 'electron.exe');
const renamedExePath = path.join(targetDir, `${productName}.exe`);

const ensurePathExists = (targetPath, label) => {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`${label}不存在：${targetPath}`);
  }
};

const ensureBuildArtifacts = () => {
  ensurePathExists(path.join(outDir, 'main', 'index.js'), '主进程构建产物');
  ensurePathExists(path.join(outDir, 'preload', 'index.mjs'), '预加载构建产物');
  ensurePathExists(path.join(outDir, 'renderer', 'index.html'), '渲染进程构建产物');
};

const copyDirectory = (sourcePath, targetPath) => {
  fs.cpSync(sourcePath, targetPath, {
    force: true,
    recursive: true
  });
};

const createPackagedManifest = () => {
  const packagedManifest = {
    name: packageJson.name,
    productName,
    version: packageJson.version,
    description: packageJson.description,
    main: packageJson.main,
    type: packageJson.type
  };

  if (packageJson.author) {
    packagedManifest.author = packageJson.author;
  }

  return packagedManifest;
};

const packageWindowsApp = () => {
  if (process.platform !== 'win32') {
    throw new Error('当前打包脚本仅支持在 Windows 环境执行。');
  }

  ensurePathExists(packageJsonPath, 'package.json');
  ensurePathExists(electronExePath, 'Electron 可执行文件');
  ensureBuildArtifacts();

  fs.rmSync(targetDir, {
    force: true,
    recursive: true
  });

  fs.mkdirSync(releaseDir, { recursive: true });
  copyDirectory(electronDistDir, targetDir);

  fs.mkdirSync(resourcesAppDir, { recursive: true });
  copyDirectory(outDir, path.join(resourcesAppDir, 'out'));

  fs.writeFileSync(
    path.join(resourcesAppDir, 'package.json'),
    JSON.stringify(createPackagedManifest(), null, 2),
    'utf8'
  );

  if (fs.existsSync(renamedExePath)) {
    fs.rmSync(renamedExePath, { force: true });
  }

  fs.renameSync(path.join(targetDir, 'electron.exe'), renamedExePath);

  console.log(`[pack:win] Windows 应用已生成：${targetDir}`);
  console.log(`[pack:win] 启动文件：${renamedExePath}`);
};

try {
  packageWindowsApp();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[pack:win] 打包失败：${message}`);
  process.exit(1);
}
