import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const files = [
  '../script.ts',
  '../build-singbox.ts',
  '../config/sing-box/adblock-vpn.template.json',
  '../config/sing-box/adblock-vpn.json',
  '../config/sing-box/adblock-vpn-ios.template.json',
  '../config/sing-box/adblock-vpn-ios.json',
  '../config/sing-box/dns-adblock.json',
  '../config/sing-box/dns-adblock-ios.json',
];

test('không còn URL raw.githubusercontent.com', () => {
  for (const file of files) {
    const text = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.ok(
      !text.includes('raw.githubusercontent.com'),
      `${file} còn URL raw.githubusercontent.com`,
    );
  }
});
