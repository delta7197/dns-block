import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';

test('srs gộp tồn tại và dưới giới hạn jsDelivr', () => {
  const size = statSync(new URL('../srs/adblock.srs', import.meta.url)).size;
  assert.ok(size > 8_000_000, `srs quá nhỏ: ${size}`);
  assert.ok(size < 20_000_000, `srs vượt 20MB: ${size}`);
});
