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

const assertNoDeprecatedDownloadDetour = (cfg: any) => {
  assert.ok(Array.isArray(cfg.http_clients), 'thiếu http_clients');
  assert.ok(
    cfg.http_clients.some((c: any) => c.tag === 'direct'),
    'thiếu http_clients.direct',
  );
  for (const rs of cfg.route.rule_set) {
    assert.equal(rs.download_detour, undefined, `${rs.tag} còn download_detour`);
    assert.equal(rs.http_client, 'direct', `${rs.tag} thiếu http_client`);
  }
};

test('adblock-vpn.json cấu trúc hợp lệ', () => {
  const cfg = read('../config/sing-box/adblock-vpn.json');
  assertNoEmptyDirectDetour(cfg);
  assertNoDeprecatedDownloadDetour(cfg);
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
  assert.deepEqual(cfg.endpoints, []);
  const tun = cfg.inbounds.find((i: any) => i.type === 'tun');
  assert.equal(tun.sniff, undefined);
  assert.equal(tun.gso, undefined);
});

test('adblock-vpn-ios.json nhẹ cho Network Extension', () => {
  const cfg = read('../config/sing-box/adblock-vpn-ios.json');
  assertNoEmptyDirectDetour(cfg);
  assertNoDeprecatedDownloadDetour(cfg);
  assert.deepEqual(cfg.endpoints, []);
  assert.equal(
    cfg.outbounds.some((o: any) => o.type === 'urltest'),
    false,
  );
  const tags = new Set(cfg.outbounds.map((o: any) => o.tag));
  const vpn = cfg.outbounds.find((o: any) => o.tag === 'VPN');
  assert.equal(vpn.type, 'selector');
  assert.ok(vpn.outbounds.includes('DIRECT'));
  assert.notEqual(vpn.default, 'DIRECT');
  for (const t of vpn.outbounds) assert.ok(tags.has(t), `member treo: ${t}`);
  assert.equal(cfg.experimental.clash_api, undefined);
  assert.ok(
    cfg.route.rule_set.some((rs: any) => rs.url.includes('adblock-ios.srs')),
  );
});

test('dns-adblock-ios.json nhẹ cho Network Extension', () => {
  const cfg = read('../config/sing-box/dns-adblock-ios.json');
  assertNoEmptyDirectDetour(cfg);
  assertNoDeprecatedDownloadDetour(cfg);
  assert.equal(cfg.route.final, 'DIRECT');
  assert.equal(cfg.dns.final, 'dns-direct');
  assert.deepEqual(cfg.endpoints, []);
  assert.equal(cfg.experimental.clash_api, undefined);
  assert.ok(
    cfg.route.rule_set.some((rs: any) => rs.url.includes('adblock-ios.srs')),
  );
});

test('dns-adblock.json không có VPN', () => {
  const cfg = read('../config/sing-box/dns-adblock.json');
  assertNoEmptyDirectDetour(cfg);
  assertNoDeprecatedDownloadDetour(cfg);
  assert.equal(cfg.route.final, 'DIRECT');
  assert.equal(cfg.dns.final, 'dns-direct');
  assert.ok(!cfg.outbounds.some((o: any) => o.tag === 'VPN'));
  assert.equal(cfg.dns.fakeip, undefined);
  const tun = cfg.inbounds.find((i: any) => i.type === 'tun');
  assert.equal(tun.sniff, undefined);
  assert.equal(tun.gso, undefined);
});
