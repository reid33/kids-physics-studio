#!/usr/bin/env node
/**
 * 发布前一致性预检脚本（零依赖，Node 20+）
 * 检查：全部 .js/.mjs 语法、全部 node --test、catalog/SW/模板版本同步、.nojekyll、排除 design/ 预缓存。
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const req = createRequire(import.meta.url);

function walkJs(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '.qa-shots' || entry.name === 'design') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkJs(full, out);
    else if (/\.(?:m?js)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const jsFiles = walkJs(root);
console.log(`[1/4] node --check 检查 ${jsFiles.length} 个脚本...`);
for (const file of jsFiles) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
}

console.log('[2/4] 检查目录清单、SW 版本、模板文档与发布基础文件...');
if (!existsSync(join(root, '.nojekyll'))) {
  throw new Error('缺少 .nojekyll 文件（GitHub Pages 发布必需）');
}
const catalog = req(join(root, 'shared', 'catalog.js'));
const swSrc = readFileSync(join(root, 'sw.js'), 'utf8');
const swMatch = swSrc.match(/const\s+cacheName\s*=\s*prefix\s*\+\s*'(v\d+)'/);
if (!swMatch) throw new Error('无法从 sw.js 解析缓存版本号');
const swVersion = swMatch[1];

const templateSrc = readFileSync(join(root, 'LESSON_TEMPLATE.md'), 'utf8');
if (!templateSrc.includes(`little-physics:<注册作用域>:${swVersion}`)) {
  throw new Error(`LESSON_TEMPLATE.md 未同步更新 SW 版本号 (${swVersion})`);
}

for (const lesson of catalog.lessons) {
  for (const rel of lesson.files) {
    if (!existsSync(join(root, rel))) throw new Error(`正式课缺少文件: ${rel}`);
  }
  const appSrc = readFileSync(join(root, 'lessons', lesson.slug, 'app.js'), 'utf8');
  if (!/window\.__LAB__\s*=/.test(appSrc)) {
    throw new Error(`lessons/${lesson.slug}/app.js 未导出统一别名 window.__LAB__`);
  }
  console.log(`  ✓ 正式课 ${lesson.slug} (${lesson.title})`);
}
console.log(`  ✓ SW 缓存版本 ${swVersion}，预告 ${catalog.upcoming.length} 节`);

console.log('[3/4] 运行全量自动化单测...');
const testFiles = readdirSync(join(root, 'tests'))
  .filter(name => name.endsWith('.test.mjs'))
  .sort()
  .map(name => join(root, 'tests', name));
execFileSync(process.execPath, ['--test', ...testFiles], { cwd: root, stdio: 'inherit' });

console.log('[4/4] 检查未排除的设计参考图提示...');
const designHits = [];
for (const lesson of catalog.lessons) {
  const designDir = join(root, 'lessons', lesson.slug, 'design');
  if (existsSync(designDir)) designHits.push(relative(root, designDir));
}
if (designHits.length) {
  console.log(`  提示：本地存在设计参考目录 (${designHits.join(', ')})，线上发布时请排除大体积参考图。`);
}
console.log('\nPASS: 所有发布前静态与单测预检通过。');
