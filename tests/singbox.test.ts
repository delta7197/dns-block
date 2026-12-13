import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildConfig } from '../lib/singbox.ts';

const template = {
  dns: { final: 'x' },
  outbounds: [],
  endpoints: [],
  route: { final: 'VPN' },
};

const sub = {
  endpoints: [{ type: 'wireguard', tag: 'wg1' }],
  outbounds: [
    { type: 'vless', tag: 'n1' },
    { type: 'ss', tag: 'n2' },
    { type: 'direct', tag: 'direct' },
    { type: 'block', tag: 'block' },
    { type: 'urltest', tag: 'auto', outbounds: ['n1', 'n2', 'wg1'] },
    { type: 'selector', tag: 'select', outbounds: ['auto', 'n1', 'n2'] },
  ],
};

test('dựng group VPN, bỏ direct/block của subscription', () => {
  const { config, proxyCount, endpointCount } = buildConfig(template, sub);
  assert.equal(proxyCount, 2);
  assert.equal(endpointCount, 1);
  assert.deepEqual(
    config.outbounds.map((o: any) => o.tag),
    ['n1', 'n2', 'DIRECT', 'VPN Auto', 'VPN'],
  );
  const vpn = config.outbounds.find((o: any) => o.tag === 'VPN');
  assert.deepEqual(vpn.outbounds, ['VPN Auto', 'DIRECT', 'n1', 'n2', 'wg1']);
  assert.equal(vpn.default, 'VPN Auto');
  const auto = config.outbounds.find((o: any) => o.tag === 'VPN Auto');
  assert.deepEqual(auto.outbounds, ['n1', 'n2', 'wg1']);
  assert.equal(auto.url, 'https://www.gstatic.com/generate_204');
  assert.equal(auto.interval, '5m');
  assert.equal(auto.tolerance, 100);
  assert.deepEqual(config.endpoints, sub.endpoints);
  assert.equal(config.route.final, 'VPN');
});

test('thiếu group thì throw', () => {
  assert.throws(
    () =>
      buildConfig(template, {
        outbounds: [{ type: 'vless', tag: 'n1' }],
        endpoints: [],
      }),
    /urltest/,
  );
  assert.throws(
    () =>
      buildConfig(template, {
        outbounds: [
          { type: 'urltest', tag: 'a', outbounds: [] },
          { type: 'vless', tag: 'n1' },
        ],
        endpoints: [],
      }),
    /selector/,
  );
});

test('thiếu hoặc sai endpoints thì throw', () => {
  const base = {
    outbounds: [
      { type: 'vless', tag: 'n1' },
      { type: 'urltest', tag: 'a', outbounds: ['n1'] },
      { type: 'selector', tag: 's', outbounds: ['a'] },
    ],
  };
  assert.throws(() => buildConfig(template, base), /endpoints/);
  assert.throws(
    () => buildConfig(template, { ...base, endpoints: {} }),
    /endpoints/,
  );
});

test('tag trùng tên reserved thì throw', () => {
  const bad = {
    endpoints: [],
    outbounds: [
      { type: 'vless', tag: 'DIRECT' },
      { type: 'urltest', tag: 'a', outbounds: [] },
      { type: 'selector', tag: 's', outbounds: [] },
    ],
  };
  assert.throws(() => buildConfig(template, bad), /tag trùng/);
});
