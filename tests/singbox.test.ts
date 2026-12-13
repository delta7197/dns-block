import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildConfig, buildIosConfig } from '../lib/singbox.ts';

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

test('desktop: bỏ endpoint, dựng VPN Auto và VPN', () => {
  const { config, proxyCount, endpointCount } = buildConfig(template, sub);
  assert.equal(proxyCount, 2);
  assert.equal(endpointCount, 0);
  assert.deepEqual(config.endpoints, []);
  assert.deepEqual(
    config.outbounds.map((o: any) => o.tag),
    ['n1', 'n2', 'DIRECT', 'VPN Auto', 'VPN'],
  );
  const vpn = config.outbounds.find((o: any) => o.tag === 'VPN');
  assert.deepEqual(vpn.outbounds, ['VPN Auto', 'DIRECT', 'n1', 'n2']);
  assert.equal(vpn.default, 'VPN Auto');
  const auto = config.outbounds.find((o: any) => o.tag === 'VPN Auto');
  assert.deepEqual(auto.outbounds, ['n1', 'n2']);
  assert.equal(auto.url, 'https://www.gstatic.com/generate_204');
  assert.equal(auto.interval, '5m');
  assert.equal(auto.tolerance, 100);
  assert.equal(config.route.final, 'VPN');
});

test('iOS: bỏ endpoint, không urltest, selector mặc định proxy đầu', () => {
  const { config, proxyCount, endpointCount } = buildIosConfig(template, sub);
  assert.equal(proxyCount, 2);
  assert.equal(endpointCount, 0);
  assert.deepEqual(config.endpoints, []);
  assert.equal(
    config.outbounds.some((o: any) => o.type === 'urltest'),
    false,
  );
  const vpn = config.outbounds.find((o: any) => o.tag === 'VPN');
  assert.deepEqual(vpn.outbounds, ['DIRECT', 'n1', 'n2']);
  assert.equal(vpn.default, 'n1');
  assert.equal(config.route.final, 'VPN');
});

test('thiếu group thì throw', () => {
  assert.throws(
    () => buildConfig(template, { outbounds: [{ type: 'vless', tag: 'n1' }] }),
    /urltest/,
  );
  assert.throws(
    () =>
      buildConfig(template, {
        outbounds: [
          { type: 'urltest', tag: 'a', outbounds: [] },
          { type: 'vless', tag: 'n1' },
        ],
      }),
    /selector/,
  );
});

test('tag trùng tên reserved thì throw', () => {
  const bad = {
    outbounds: [
      { type: 'vless', tag: 'DIRECT' },
      { type: 'urltest', tag: 'a', outbounds: [] },
      { type: 'selector', tag: 's', outbounds: [] },
    ],
  };
  assert.throws(() => buildConfig(template, bad), /tag trùng/);
});
