import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeRuleLine,
  mergeRuleLists,
  assertNoFetchErrors,
} from '../lib/adblock.ts';

test('domain trần thành rule suffix', () => {
  assert.equal(normalizeRuleLine('ads.example.com'), '||ads.example.com^');
});

test('hosts line thành rule suffix', () => {
  assert.equal(normalizeRuleLine('0.0.0.0 tracker.test'), '||tracker.test^');
  assert.equal(normalizeRuleLine('127.0.0.1\tbad.test'), '||bad.test^');
});

test('rule AdGuard giữ nguyên', () => {
  assert.equal(normalizeRuleLine('||cdn.test^'), '||cdn.test^');
  assert.equal(normalizeRuleLine('@@||good.test^'), '@@||good.test^');
});

test('comment, header, dòng trống', () => {
  assert.equal(normalizeRuleLine('! comment'), null);
  assert.equal(normalizeRuleLine('# comment'), null);
  assert.equal(normalizeRuleLine('   '), null);
  assert.equal(normalizeRuleLine('[Adblock Plus]'), '[Adblock Plus]');
});

test('merge chuẩn hóa và dedupe, giữ thứ tự', () => {
  const r = mergeRuleLists(['a.com\n||b.com^\n! c', '0.0.0.0 a.com\nb.com']);
  assert.deepEqual(r.lines, ['||a.com^', '||b.com^']);
  assert.equal(r.total, 4);
  assert.equal(r.duplicates, 2);
});

test('lỗi tải nguồn thì abort', () => {
  assert.doesNotThrow(() => assertNoFetchErrors([]));
  assert.throws(
    () => assertNoFetchErrors([{ url: 'u', error: 'HTTP 404' }]),
    /HTTP 404/,
  );
});
