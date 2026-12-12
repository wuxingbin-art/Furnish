#!/usr/bin/env node
/**
 * Furnish 零依赖构建脚本
 * - node build.mjs           将 src/* 模块组装为单文件离线可用的 index.html
 * - node build.mjs --watch   监听 src/* 修改并自动重新构建 index.html
 * - node build.mjs --extract 从现有 index.html 初始化提取 src/*（默认不覆盖已有 src）
 */
import { existsSync, mkdirSync, readFileSync, watch, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import vm from 'node:vm';

const ROOT = dirname(fileURLToPath(import.meta.url));
const SRC = join(ROOT, 'src');
const OUT = join(ROOT, 'index.html');

const FILES = {
  template: join(SRC, 'template.html'),
  styles: join(SRC, 'styles.css'),
  i18n: join(SRC, 'i18n.js'),
  studio: join(SRC, 'studio.js'),
  plans: join(SRC, 'plans.js'),
  app2d: join(SRC, 'app2d.js'),
  extensions: join(SRC, 'extensions.js'),
  api: join(SRC, 'api.js'),
  importmap: join(SRC, 'vendor-importmap.json'),
  view3d: join(SRC, 'view3d.js'),
};

function readNorm(p) {
  return readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
}

function extractFromMonolith(force = false) {
  if (existsSync(FILES.template) && !force) {
    console.error('src/ 已存在，跳过提取（如需强制覆盖请传入 --force）');
    process.exit(1);
  }
  mkdirSync(SRC, { recursive: true });
  const lines = readNorm(OUT).split('\n');

  // 按原始 index.html 结构精确切片（1-based 行号转 0-based slice）
  const headTop = lines.slice(0, 14).join('\n');         // L1..L14 (<style>)
  const styles = lines.slice(14, 603).join('\n');        // L15..L603
  const bodyHtml = lines.slice(603, 852).join('\n');     // L604 (</style>)..L852
  const studioJs = lines.slice(853, 1571).join('\n');    // L854..L1571
  const i18nJs = lines.slice(1573, 1624).join('\n');     // L1574..L1624
  const plansJs = lines.slice(1624, 2749).join('\n');    // L1625..L2749
  const app2dJs = lines.slice(2749, 5053).join('\n');    // L2750..L5053
  const importmapJson = lines[5056].trim();              // L5057
  const view3dJs = lines.slice(5059, 6377).join('\n');   // L5060..L6377

  const template = [
    headTop,
    '/* __FURNISH_STYLES__ */',
    bodyHtml,
    '<script>',
    '/* __FURNISH_I18N__ */',
    '</script>',
    '<script>',
    '/* __FURNISH_STUDIO__ */',
    '</script>',
    '<script>',
    '/* __FURNISH_PLANS__ */',
    '/* __FURNISH_APP2D__ */',
    '/* __FURNISH_API__ */',
    '</script>',
    '<!-- three.js r160（base64 内联，离线可用）。放在页面末尾：先完成 2D 界面的解析与首屏绘制 -->',
    '<script type="importmap">',
    '/* __FURNISH_IMPORTMAP__ */',
    '</script>',
    '<script type="module">',
    '/* __FURNISH_VIEW3D__ */',
    '</script>',
    '</body>',
    '</html>',
    '',
  ].join('\n');

  writeFileSync(FILES.template, template, 'utf8');
  writeFileSync(FILES.styles, styles + '\n', 'utf8');
  writeFileSync(FILES.i18n, i18nJs + '\n', 'utf8');
  writeFileSync(FILES.studio, studioJs + '\n', 'utf8');
  writeFileSync(FILES.plans, plansJs + '\n', 'utf8');
  writeFileSync(FILES.app2d, app2dJs + '\n', 'utf8');
  writeFileSync(FILES.api, '// 二次开发扩展 API (window.FurnishAPI)\n', 'utf8');
  writeFileSync(FILES.importmap, importmapJson + '\n', 'utf8');
  writeFileSync(FILES.view3d, view3dJs + '\n', 'utf8');
  console.log('✓ 已成功将 index.html 拆分为 src/ 模块化文件');
}

export function build() {
  const t0 = performance.now();
  const tpl = readNorm(FILES.template);
  // 校验 importmap 必须是合法 JSON
  const importmap = JSON.parse(readNorm(FILES.importmap));
  for (const [name,file] of [
    ['loaders/GLTFLoader.js','GLTFLoader.js'],
    ['utils/BufferGeometryUtils.js','BufferGeometryUtils.js'],
  ]) {
    const license = readNorm(join(SRC,'vendor','LICENSE.three.txt'));
    const source = '/*\n'+license+'\n*/\n'+readNorm(join(SRC,'vendor',file)).replace('../utils/BufferGeometryUtils.js','three/addons/utils/BufferGeometryUtils.js');
    importmap.imports['three/addons/'+name] = 'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
  }
  const rawMap = JSON.stringify(importmap);
  const modelData = Object.fromEntries(['SheenChair.glb','SheenWoodLeatherSofa.glb'].map(name=>[
    name,gzipSync(readFileSync(join(SRC,'models',name)),{level:9}).toString('base64')
  ]));

  const i18nCode = readNorm(FILES.i18n).trimEnd();
  const studioCode = readNorm(FILES.studio).trimEnd();
  const plansCode = readNorm(FILES.plans).trimEnd();
  const app2dCode = readNorm(FILES.app2d).trimEnd();
  const extensionsCode = readNorm(FILES.extensions).trimEnd();
  const apiCode = existsSync(FILES.api) ? readNorm(FILES.api).trimEnd() : '';
  const view3dCode = readNorm(FILES.view3d).trimEnd();

  // 编译期语法与同作用域重名变量校验（毫秒级快速报错）
  for (const [label, code] of [
    ['src/i18n.js', i18nCode],
    ['src/studio.js', studioCode],
    ['src/plans.js', plansCode],
    ['src/app2d.js', app2dCode],
    ['src/extensions.js', extensionsCode],
    ['src/api.js', apiCode],
    ['src/view3d.js', view3dCode],
    ['combined application', [i18nCode, studioCode, plansCode, app2dCode, extensionsCode, apiCode].join('\n')],
  ]) {
    if (code) new vm.Script(code, { filename: label });
  }

  const replacements = [
    ['/* __FURNISH_STYLES__ */', () => readNorm(FILES.styles).trimEnd()],
    ['/* __FURNISH_I18N__ */', () => i18nCode],
    ['/* __FURNISH_STUDIO__ */', () => studioCode],
    ['/* __FURNISH_PLANS__ */', () => plansCode],
    ['/* __FURNISH_APP2D__ */', () => app2dCode],
    ['/* __FURNISH_API__ */', () => extensionsCode.replace('const BUNDLED_MODEL_DATA = null;', 'const BUNDLED_MODEL_DATA = '+JSON.stringify(modelData)+';') + '\n' + apiCode],
    ['/* __FURNISH_IMPORTMAP__ */', () => rawMap],
    ['/* __FURNISH_VIEW3D__ */', () => view3dCode],
  ];

  let out = tpl;
  for (const [token, getter] of replacements) {
    if (!out.includes(token)) throw new Error(`模板缺少占位符: ${token}`);
    // 使用函数作为 replace 第二参数，避免源码中的 $& / $' / $` 被当作正则替换符！
    const content = getter();
    out = out.replace(token, () => content);
  }

  writeFileSync(OUT, out, 'utf8');
  const kb = (Buffer.byteLength(out, 'utf8') / 1024).toFixed(1);
  const ms = (performance.now() - t0).toFixed(1);
  console.log(`✓ 构建完成 → index.html (${kb} KB, ${ms} ms)`);
}

const args = process.argv.slice(2);
if (args.includes('--extract')) {
  extractFromMonolith(args.includes('--force'));
} else if (args.includes('--watch')) {
  build();
  console.log('👀 正在监听 src/ 变更...');
  let timer = null;
  watch(SRC, { persistent: true }, (_event, filename) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        console.log(`\n↻ 检测到修改: ${filename || 'src'}`);
        build();
      } catch (err) {
        console.error('✗ 构建失败:', err.message);
      }
    }, 60);
  });
} else {
  build();
}
