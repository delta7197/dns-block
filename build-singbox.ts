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
