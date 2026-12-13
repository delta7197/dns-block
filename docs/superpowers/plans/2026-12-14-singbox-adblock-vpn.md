# Triển khai cấu hình sing-box adblock + VPN — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sinh ra `config/sing-box/adblock-vpn.json` hợp lệ, tương đương `adblock-vpn.yml`, và sửa cấu hình sing-box adblock-only đang hỏng.

**Architecture:** Tách phần xử lý list thuần (chuẩn hóa + dedupe) và phần ghép config (subscription → group VPN) thành hai module có test riêng. Hai script build (`.srs`, config) chỉ lo I/O và gọi `sing-box check` trước khi ghi output. Template tĩnh giữ DNS/TUN/route; script chỉ điền `outbounds`/`endpoints` và dựng lại group.

**Tech Stack:** TypeScript chạy bằng `ts-node` (script) và Node 24 native type stripping (`node --test` cho test), `node:test`, sing-box CLI 1.13.7/1.14.9.

**Spec:** `docs/superpowers/specs/2026-12-14-singbox-adblock-vpn-design.md`

## Global Constraints

- Target cả sing-box **1.13.7** (đang cài) và **1.14.9**; không dùng trường legacy: `dns.fakeip`, `independent_cache`, `sniff`/`sniff_override_destination`/`gso` trên TUN inbound.
- Không thêm dependency npm mới.
- Danh sách nguồn cố định: Hagezi **Pro** (`adblock/pro.txt`, không phải `pro.plus.txt`), fake, popupads, tif, doh, nosafesearch, dyndns, hoster, urlshortener, spam-tlds, gambling, social + neodevhost + bigdargon.
- Output `.srs` phải **< 20 MB** (giới hạn jsDelivr) và nằm ở `srs/adblock.srs`.
- `config/sing-box/adblock-vpn.json` phải pass `sing-box check` trước khi được ghi; JSON 2-space, kết thúc bằng newline.
- Không push git; chỉ commit. Remote rule-set chỉ thấy list mới sau khi người dùng push `srs/adblock.srs`.
- Đường dẫn cố định: template `config/sing-box/adblock-vpn.template.json`, output `config/sing-box/adblock-vpn.json`, script `build-singbox.ts`, module `lib/adblock.ts`, `lib/singbox.ts`.

## Review Focus

- Subscription có outbound `direct`/`block` hoặc thiếu group: build phải loại chúng khỏi nhóm VPN và fail rõ ràng, không để DIRECT lọt vào `VPN Auto`.
- Một nguồn list trả 404/HTML: build phải dừng trước khi ghi `.srs`, không âm thầm ship list yếu hơn.
- Nguồn mới có comment, dòng trống, hosts line, domain trần, trùng lặp: phải chuẩn hóa thành `||domain^`, dedupe, converter không lỗi parse.
- Chạy trên sing-box 1.14.9 (máy mới qua `pnpm setup`): cả hai config vẫn pass check, không còn trường bị xóa.
- URL rule-set remote 404/stale: config vẫn "hợp lệ" nhưng chặn im lặng; phải kiểm tra URL sau khi push và ghi rõ thứ tự push.

---

### Task 1: Module chuẩn hóa list

**Files:**
- Create: `lib/adblock.ts`
- Create: `tests/adblock.test.ts`
- Modify: `package.json` (thêm script `test`)

**Interfaces:**
- Produces:
  - `normalizeRuleLine(line: string): string | null`
  - `mergeRuleLists(texts: string[]): { lines: string[]; total: number; duplicates: number }`
  - `assertNoFetchErrors(errors: { url: string; error: string }[]): void`

- [ ] **Step 1: Viết test thất bại**

`tests/adblock.test.ts`:

```ts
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
```

Thêm vào `package.json`:

```json
"test": "node --test \"tests/**/*.test.ts\""
```

- [ ] **Step 2: Chạy test để thấy fail**

Run: `node --test tests/adblock.test.ts`
Expected: FAIL — `Cannot find module '../lib/adblock.ts'`.

- [ ] **Step 3: Implement `lib/adblock.ts`**

Ba hàm export đúng chữ ký trên. Quy tắc:

- `trim()`, bỏ `\r`; trả `null` nếu rỗng hoặc bắt đầu bằng `!` / `#`.
- Hosts line khớp `/^(?:\d{1,3}\.){3}\d{1,3}\s+(\S+)$/` → `||<domain>^`.
- Domain trần khớp `/^[a-z0-9_-]+(?:\.[a-z0-9_-]+)+$/i` → `||<line>^`.
- Còn lại giữ nguyên (AdGuard rule, header `[Adblock Plus]`, exception `@@`).
- `mergeRuleLists`: duyệt từng text, split `\n`, chuẩn hóa, đếm `total` trên các dòng không null, dedupe bằng `Set` giữ thứ tự; `duplicates = total - lines.length`.
- `assertNoFetchErrors`: throw `Error` với message chứa từng cặp `url: error` nếu mảng không rỗng.

- [ ] **Step 4: Chạy test để thấy pass**

Run: `node --test tests/adblock.test.ts`
Expected: 6 tests pass, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add lib/adblock.ts tests/adblock.test.ts package.json
git commit -m "feat: add adblock list normalization helpers"
```

---

### Task 2: Build lại `.srs` khớp bản Clash

**Files:**
- Modify: `script.ts`
- Create: `srs/adblock.srs` (build artifact)
- Delete: `srs/hagezi/adblock-hagezi.srs`
- Create: `tests/srs.test.ts`

**Interfaces:**
- Consumes: `mergeRuleLists`, `assertNoFetchErrors` từ Task 1.
- Produces: `srs/adblock.srs` cho Task 4/5.

- [ ] **Step 1: Viết test thất bại**

`tests/srs.test.ts`:

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';

test('srs gộp tồn tại và dưới giới hạn jsDelivr', () => {
  const size = statSync(new URL('../srs/adblock.srs', import.meta.url)).size;
  assert.ok(size > 8_000_000, `srs quá nhỏ: ${size}`);
  assert.ok(size < 20_000_000, `srs vượt 20MB: ${size}`);
});
```

- [ ] **Step 2: Chạy test để thấy fail**

Run: `node --test tests/srs.test.ts`
Expected: FAIL — `ENOENT ... srs/adblock.srs`.

- [ ] **Step 3: Sửa `script.ts`**

- Import `mergeRuleLists`, `assertNoFetchErrors` từ `./lib/adblock.ts`.
- `AdblockFilterList` sửa thành (giữ `anti.piracy`, `nsfw` comment):

```ts
const AdblockFilterList = [
  'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/pro.txt',
  'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/fake.txt',
  'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/popupads.txt',
  'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/tif.txt',
  'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/doh-vpn-proxy-bypass.txt',
  'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/nosafesearch.txt',
  'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/dyndns.txt',
  'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/hoster.txt',
  'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/urlshortener.txt',
  'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/spam-tlds-adblock.txt',
  'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/gambling.txt',
  'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/social.txt',
  'https://raw.githubusercontent.com/neodevpro/neodevhost/master/domain',
  'https://raw.githubusercontent.com/bigdargon/hostsVN/master/option/domain.txt',
]
```

- Sau khi fetch: gọi `assertNoFetchErrors(errorItems)` để dừng nếu có nguồn lỗi.
- Thay khối merge/dedupe thủ công bằng:

```ts
const { lines, total, duplicates } = mergeRuleLists(
  successItems.map((item) => item.data ?? ''),
);
console.log(`Tổng dòng: ${total} | trùng: ${duplicates} | còn: ${lines.length}`);
writeFileSync(TXT_FILE, lines.join('\n'), 'utf-8');
```

- Đổi `TXT_FILE = 'adblock.txt'`, `SRS_FILE = 'srs/adblock.srs'`.
- Giữ nguyên `convertToSRS` và `RULE_TYPE = 'adguard'`.

- [ ] **Step 4: Build `.srs`**

Run: `pnpm build`
Expected: không có dòng lỗi nguồn; `sing-box` in `parsed rules: ~2.0M/~2.0M`; kết thúc `Successfully converted: srs/adblock.srs`.

- [ ] **Step 5: Chạy test để thấy pass**

Run: `node --test tests/srs.test.ts`
Expected: PASS.

- [ ] **Step 6: Xóa file cũ và commit**

```bash
git rm srs/hagezi/adblock-hagezi.srs
git add script.ts srs/adblock.srs tests/srs.test.ts
git commit -m "feat: rebuild merged adblock srs with clash list parity"
```

---

### Task 3: Module ghép config sing-box

**Files:**
- Create: `lib/singbox.ts`
- Create: `tests/singbox.test.ts`

**Interfaces:**
- Produces:
  - `buildConfig(template: any, subscription: any): { config: any; proxyCount: number; endpointCount: number }`
  - Outbound tags cố định: `DIRECT`, `VPN Auto` (urltest), `VPN` (selector).

- [ ] **Step 1: Viết test thất bại**

`tests/singbox.test.ts`:

```ts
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
```

- [ ] **Step 2: Chạy test để thấy fail**

Run: `node --test tests/singbox.test.ts`
Expected: FAIL — `Cannot find module '../lib/singbox.ts'`.

- [ ] **Step 3: Implement `lib/singbox.ts`**

- `proxies` = `subscription.outbounds` có `type` không thuộc `selector`, `urltest`, `direct`, `block`.
- Validate: `subscription.outbounds` là mảng; đúng 1 `urltest`, đúng 1 `selector`, `proxies.length > 0`; tag proxy/endpoint không trùng `DIRECT`, `VPN`, `VPN Auto`.
- `members = [...proxyTags, ...endpointTags]`.
- `VPN Auto` = `{ type: 'urltest', tag: 'VPN Auto', outbounds: members, url: 'https://www.gstatic.com/generate_204', interval: '5m', tolerance: 100 }`.
- `VPN` = `{ type: 'selector', tag: 'VPN', outbounds: ['VPN Auto', 'DIRECT', ...members], default: 'VPN Auto' }`.
- `config = { ...template, endpoints: subscription.endpoints ?? [], outbounds: [...proxies, { type: 'direct', tag: 'DIRECT' }, vpnAuto, vpn] }`.
- Message lỗi tiếng Việt chứa `urltest`, `selector`, hoặc `tag trùng` để test khớp.

- [ ] **Step 4: Chạy test để thấy pass**

Run: `node --test tests/singbox.test.ts`
Expected: 3 tests pass.

- [ ] **Step 5: Commit**

```bash
git add lib/singbox.ts tests/singbox.test.ts
git commit -m "feat: add sing-box config builder"
```

---

### Task 4: Template, script build và config sinh ra

**Files:**
- Create: `config/sing-box/adblock-vpn.template.json`
- Create: `build-singbox.ts`
- Create: `config/sing-box/adblock-vpn.json` (generated, commit)
- Create: `tests/generated-config.test.ts`
- Modify: `package.json`

**Interfaces:**
- Consumes: `buildConfig` từ Task 3; `srs/adblock.srs` từ Task 2 (tham chiếu qua URL remote).
- Produces: `config/sing-box/adblock-vpn.json`.

- [ ] **Step 1: Viết test thất bại**

`tests/generated-config.test.ts` — phần `adblock-vpn`:

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) =>
  JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

test('adblock-vpn.json cấu trúc hợp lệ', () => {
  const cfg = read('../config/sing-box/adblock-vpn.json');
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
```

- [ ] **Step 2: Chạy test để thấy fail**

Run: `node --test tests/generated-config.test.ts`
Expected: FAIL — `ENOENT ... adblock-vpn.json`.

- [ ] **Step 3: Tạo template**

`config/sing-box/adblock-vpn.template.json` đúng nội dung sau (giá trị đã chốt trong spec §7.2–7.5):

```json
{
  "log": { "level": "info", "timestamp": true },
  "dns": {
    "servers": [
      { "type": "local", "tag": "dns-local" },
      { "type": "https", "tag": "dns-direct", "server": "1.1.1.1", "detour": "DIRECT" },
      { "type": "https", "tag": "dns-proxy", "server": "1.1.1.1", "detour": "VPN" },
      { "type": "fakeip", "tag": "dns-fakeip", "inet4_range": "198.18.0.0/16", "inet6_range": "fc00::/18" }
    ],
    "rules": [
      {
        "domain_suffix": [".lan", ".local", "msftncsi.com", "msftconnecttest.com", "localhost.ptlogin2.qq.com", "localhost.sec.qq.com", "localhost.work.weixin.qq.com"],
        "server": "dns-local"
      },
      { "domain_regex": ["^time\\..*\\.com$", "^ntp\\..*\\.com$"], "server": "dns-local" },
      { "query_type": ["A", "AAAA"], "server": "dns-fakeip" }
    ],
    "final": "dns-proxy",
    "strategy": "prefer_ipv4"
  },
  "inbounds": [
    {
      "type": "tun",
      "tag": "tun-in",
      "address": ["172.19.0.1/30", "fdfe:dcba:9876::1/126"],
      "mtu": 1500,
      "auto_route": true,
      "platform": { "http_proxy": { "enabled": false } }
    }
  ],
  "outbounds": [],
  "endpoints": [],
  "route": {
    "auto_detect_interface": true,
    "default_domain_resolver": "dns-direct",
    "rule_set": [
      {
        "type": "remote", "tag": "adblock", "format": "binary",
        "url": "https://cdn.jsdelivr.net/gh/delta7197/dns-block@master/srs/adblock.srs",
        "download_detour": "DIRECT", "update_interval": "24h"
      },
      {
        "type": "remote", "tag": "geosite-ads", "format": "binary",
        "url": "https://raw.githubusercontent.com/SagerNet/sing-geosite/rule-set/geosite-category-ads-all.srs",
        "download_detour": "DIRECT", "update_interval": "24h"
      }
    ],
    "rules": [
      { "action": "sniff" },
      { "protocol": "dns", "action": "hijack-dns" },
      { "rule_set": ["adblock", "geosite-ads"], "action": "reject" },
      { "ip_is_private": true, "action": "route", "outbound": "DIRECT" }
    ],
    "final": "VPN"
  },
  "experimental": {
    "cache_file": { "enabled": true, "store_fakeip": true },
    "clash_api": { "external_controller": "127.0.0.1:9090" }
  }
}
```

- [ ] **Step 4: Implement `build-singbox.ts`**

```ts
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { buildConfig } from './lib/singbox.ts';

const SUB_URL =
  'https://raw.githubusercontent.com/Au1rxx/free-vpn-subscriptions/main/output/singbox.json';
const TEMPLATE_PATH = 'config/sing-box/adblock-vpn.template.json';
const OUTPUT_PATH = 'config/sing-box/adblock-vpn.json';
const TMP_PATH = 'config/sing-box/.adblock-vpn.tmp.json';

async function main() {
  const template = JSON.parse(readFileSync(TEMPLATE_PATH, 'utf8'));
  const res = await fetch(SUB_URL);
  if (!res.ok) throw new Error(`tải subscription thất bại: HTTP ${res.status}`);
  const sub = await res.json();
  const { config, proxyCount, endpointCount } = buildConfig(template, sub);
  const json = JSON.stringify(config, null, 2) + '\n';
  writeFileSync(TMP_PATH, json);
  try {
    execFileSync('sing-box', ['check', '-c', TMP_PATH], { stdio: 'pipe' });
  } catch (e: any) {
    rmSync(TMP_PATH, { force: true });
    throw new Error(`sing-box check thất bại:\n${e.stderr?.toString() ?? e.message}`);
  }
  writeFileSync(OUTPUT_PATH, json);
  rmSync(TMP_PATH, { force: true });
  console.log(`✅ ${OUTPUT_PATH}: ${proxyCount} proxy, ${endpointCount} endpoint`);
}

main().catch((e) => {
  console.error(`❌ ${e.message}`);
  process.exit(1);
});
```

Thêm vào `package.json`:

```json
"build:singbox": "ts-node build-singbox.ts",
"build:all": "pnpm build && pnpm build:singbox"
```

- [ ] **Step 5: Sinh config**

Run: `pnpm build:singbox`
Expected: in `✅ config/sing-box/adblock-vpn.json: <N> proxy, <M> endpoint`; không có lỗi check.

- [ ] **Step 6: Chạy test để thấy pass**

Run: `node --test tests/generated-config.test.ts`
Expected: 1 test pass.

- [ ] **Step 7: Validate trực tiếp**

Run: `sing-box check -c config/sing-box/adblock-vpn.json`
Expected: exit 0.

- [ ] **Step 8: Commit**

```bash
git add config/sing-box/adblock-vpn.template.json config/sing-box/adblock-vpn.json build-singbox.ts tests/generated-config.test.ts package.json
git commit -m "feat: generate adblock-vpn sing-box config"
```

---

### Task 5: Migrate `dns-adblock.json`

**Files:**
- Modify: `config/sing-box/dns-adblock.json`
- Modify: `tests/generated-config.test.ts`

**Interfaces:**
- Consumes: cùng rule-set `adblock` + `geosite-ads` từ Task 4.

- [ ] **Step 1: Thêm test thất bại**

Thêm vào `tests/generated-config.test.ts`:

```ts
test('dns-adblock.json không có VPN', () => {
  const cfg = read('../config/sing-box/dns-adblock.json');
  assert.equal(cfg.route.final, 'DIRECT');
  assert.equal(cfg.dns.final, 'dns-direct');
  assert.ok(!cfg.outbounds.some((o: any) => o.tag === 'VPN'));
  assert.equal(cfg.dns.fakeip, undefined);
  const tun = cfg.inbounds.find((i: any) => i.type === 'tun');
  assert.equal(tun.sniff, undefined);
  assert.equal(tun.gso, undefined);
});
```

- [ ] **Step 2: Chạy test để thấy fail**

Run: `node --test tests/generated-config.test.ts`
Expected: FAIL ở test mới (config cũ chưa có `dns.final: dns-direct`).

- [ ] **Step 3: Thay nội dung `config/sing-box/dns-adblock.json`**

```json
{
  "log": { "level": "info", "timestamp": true },
  "dns": {
    "servers": [
      { "type": "local", "tag": "dns-local" },
      { "type": "https", "tag": "dns-direct", "server": "1.1.1.1", "detour": "DIRECT" },
      { "type": "fakeip", "tag": "dns-fakeip", "inet4_range": "198.18.0.0/16", "inet6_range": "fc00::/18" }
    ],
    "rules": [
      {
        "domain_suffix": [".lan", ".local", "msftncsi.com", "msftconnecttest.com", "localhost.ptlogin2.qq.com", "localhost.sec.qq.com", "localhost.work.weixin.qq.com"],
        "server": "dns-local"
      },
      { "domain_regex": ["^time\\..*\\.com$", "^ntp\\..*\\.com$"], "server": "dns-local" },
      { "query_type": ["A", "AAAA"], "server": "dns-fakeip" }
    ],
    "final": "dns-direct",
    "strategy": "prefer_ipv4"
  },
  "inbounds": [
    {
      "type": "tun",
      "tag": "tun-in",
      "address": ["172.19.0.1/30", "fdfe:dcba:9876::1/126"],
      "mtu": 1500,
      "auto_route": true,
      "platform": { "http_proxy": { "enabled": false } }
    }
  ],
  "outbounds": [{ "type": "direct", "tag": "DIRECT" }],
  "route": {
    "auto_detect_interface": true,
    "default_domain_resolver": "dns-direct",
    "rule_set": [
      {
        "type": "remote", "tag": "adblock", "format": "binary",
        "url": "https://cdn.jsdelivr.net/gh/delta7197/dns-block@master/srs/adblock.srs",
        "download_detour": "DIRECT", "update_interval": "24h"
      },
      {
        "type": "remote", "tag": "geosite-ads", "format": "binary",
        "url": "https://raw.githubusercontent.com/SagerNet/sing-geosite/rule-set/geosite-category-ads-all.srs",
        "download_detour": "DIRECT", "update_interval": "24h"
      }
    ],
    "rules": [
      { "action": "sniff" },
      { "protocol": "dns", "action": "hijack-dns" },
      { "rule_set": ["adblock", "geosite-ads"], "action": "reject" },
      { "ip_is_private": true, "action": "route", "outbound": "DIRECT" }
    ],
    "final": "DIRECT"
  },
  "experimental": { "cache_file": { "enabled": true, "store_fakeip": true } }
}
```

- [ ] **Step 4: Chạy test và check**

Run: `node --test tests/generated-config.test.ts`
Expected: 2 tests pass.

Run: `sing-box check -c config/sing-box/dns-adblock.json`
Expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add config/sing-box/dns-adblock.json tests/generated-config.test.ts
git commit -m "fix: migrate sing-box adblock config to new dns format"
```

---

### Task 6: Kiểm chứng cuối trên cả hai phiên bản

**Files:** không tạo file mới; chỉ sửa nếu phát hiện lỗi.

- [ ] **Step 1: Chạy toàn bộ test**

Run: `pnpm test`
Expected: tất cả test pass (adblock, srs, singbox, generated-config).

- [ ] **Step 2: Check trên sing-box 1.13.7**

Run: `sing-box check -c config/sing-box/adblock-vpn.json && sing-box check -c config/sing-box/dns-adblock.json`
Expected: cả hai exit 0.

- [ ] **Step 3: Check trên sing-box 1.14.9**

Tải bản portable vào thư mục tạm riêng (không đặt trong repo), ví dụ `%TEMP%\sb1149\`, giải nén, rồi chạy:

Run: `"%TEMP%\sb1149\sing-box-1.14.9-windows-amd64\sing-box.exe" check -c config/sing-box/adblock-vpn.json`
Expected: exit 0, không có FATAL. Lặp lại với `dns-adblock.json`.

- [ ] **Step 4: Kiểm tra URL rule-set**

Run: `curl -sI "https://cdn.jsdelivr.net/gh/delta7197/dns-block@master/srs/adblock.srs" | head -1`
Expected: `HTTP/2 200` (sau khi người dùng push; trước push vẫn 200 với file cũ).

- [ ] **Step 5: Ghi chú bàn giao**

Nhắc người dùng: commit xong phải **push** thì jsDelivr mới phục vụ `srs/adblock.srs` mới; `sing-box check` không phát hiện URL 404. Chạy thử `sing-box run` là việc của người dùng vì sẽ đổi TUN/route của máy.

- [ ] **Step 6: Commit nếu có sửa**

```bash
git add config/ lib/ tests/ build-singbox.ts script.ts package.json
git commit -m "chore: verify sing-box configs on 1.13.7 and 1.14.9"
```
