import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) =>
  JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

const assertNoEmptyDirectDetour = (cfg: any) => {
  for (const server of cfg.dns.servers) {
    assert.notEqual(
      server.detour,
      'DIRECT',
      `${server.tag} detour tới direct rỗng sẽ FATAL lúc start`,
    );
  }
};

test('adblock-vpn.json cấu trúc hợp lệ', () => {
  const cfg = read('../config/sing-box/adblock-vpn.json');
  assertNoEmptyDirectDetour(cfg);
  const tags = new Set([
    ...cfg.outbounds.map((o: any) => o.tag),
    ...cfg.endpoints.map((e: any) => e.tag),
  ]);
  const vpn = cfg.outbounds.find((o: any) => o.tag === 'VPN');
  const auto = cfg.outbounds.find((o: any) => o.tag === 'VPN Auto');
  assert.equal(vpn.type, 'selector');
  assert.equal(auto.type, 'urltest');
  assert.equal(vpn.outbounds[0], 'VPN Auto');
  assert.ok(vpn.outbounds.includes('DIRECT'));
  assert.ok(!auto.outbounds.includes('DIRECT'));
  for (const t of vpn.outbounds) assert.ok(tags.has(t), `member treo: ${t}`);
  assert.deepEqual(
    cfg.outbounds.filter((o: any) => o.type === 'direct').map((o: any) => o.tag),
    ['DIRECT'],
  );
  assert.equal(cfg.route.final, 'VPN');
  assert.equal(cfg.dns.final, 'dns-proxy');
  assert.equal(cfg.dns.fakeip, undefined);
  const tun = cfg.inbounds.find((i: any) => i.type === 'tun');
  assert.equal(tun.sniff, undefined);
  assert.equal(tun.gso, undefined);
});

test('dns-adblock.json không có VPN', () => {
  const cfg = read('../config/sing-box/dns-adblock.json');
  assertNoEmptyDirectDetour(cfg);
  assert.equal(cfg.route.final, 'DIRECT');
  assert.equal(cfg.dns.final, 'dns-direct');
  assert.ok(!cfg.outbounds.some((o: any) => o.tag === 'VPN'));
  assert.equal(cfg.dns.fakeip, undefined);
  const tun = cfg.inbounds.find((i: any) => i.type === 'tun');
  assert.equal(tun.sniff, undefined);
  assert.equal(tun.gso, undefined);
});
