/**
 * 兼容性门禁：DSH 0.3.0-rc.4 起 session format 是 v4，message source 不再允许
 * 旧的 `{ kind: 'plugin', plugin: '…' }` 包装（v4 原生 admission 直接拒收：
 * "format v4 message requires a producer-owned source kind"）。
 *
 * 本用例锁死两件事：
 *   1. 串口占用通知的 source 必须是生产者自己的 kind + notice form + 合法 summary；
 *   2. lib/ 下不得再出现遗留的 plugin wrapper source。
 * 运行：npm test 或 node --test tests/context-source-gate.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ownerNoticeSource } from '../lib/index.js';

const CONTEXT_FORMS = new Set(['instructions', 'catalog', 'snapshot', 'notice', 'relay', 'recall']);

test('DSH v4：ownerNoticeSource 用 producer-owned kind、form=notice、summary', () => {
  const session = { id: 'sess-1', info: { path: '/dev/cu.test' }, opts: { baudRate: 115200 } };
  for (const action of [{ kind: 'close' }, { kind: 'update', changes: { baudRate: 9600 } }, { kind: 'unknown' }, undefined]) {
    const source = ownerNoticeSource(session, action);
    assert.equal(typeof source.kind, 'string');
    assert.ok(source.kind.length > 0, 'kind 不能为空');
    assert.notEqual(source.kind, 'plugin', 'v4 已退役的 plugin 包装 kind 必须消失');
    assert.equal(source.kind, 'plugin:dsh-shinki-serial-monitor');
    assert.equal('plugin' in source, false, '不再带 plugin 包装字段');
    assert.ok(CONTEXT_FORMS.has(source.form), 'form 必须是 DSH ContextForm');
    assert.equal(source.form, 'notice');
    assert.ok(typeof source.summary === 'string' && source.summary.length > 0 && source.summary.length <= 120);
    assert.ok(JSON.stringify(source).length > 0, 'source 必须可无损 JSON 序列化');
  }
});

test('lib/ 下不得出现退役的 { kind: "plugin" } source 包装', () => {
  const dir = new URL('../lib/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const raw = fs.readFileSync(new URL('./' + f, dir), 'utf8');
    const src = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/kind\s*:\s*['"]plugin['"]/.test(src), `${f} 还残留 legacy plugin source`);
  }
});

test('notifyOwner 的 followup 仍走 createUserMessage + ownerNoticeSource', () => {
  const src = fs.readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8');
  assert.match(src, /agent\.followup\(createUserMessage\(\{/);
  assert.match(src, /source:\s*ownerNoticeSource\(session, action\)/);
});

test('engines.dsh 兼容范围覆盖 0.3.0-rc.4 到 0.4.x（防止再次被 0.4 拒绝加载）', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.engines.dsh, '>=0.3.0-rc.4 <0.5.0');
});
