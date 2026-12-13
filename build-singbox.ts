import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { buildConfig, buildIosConfig } from './lib/singbox.ts';

const SUB_URL =
  'https://cdn.jsdelivr.net/gh/Au1rxx/free-vpn-subscriptions@main/output/singbox.json';

const JOBS = [
  {
    label: 'desktop',
    template: 'config/sing-box/adblock-vpn.template.json',
    output: 'config/sing-box/adblock-vpn.json',
    build: buildConfig,
  },
  {
    label: 'ios',
    template: 'config/sing-box/adblock-vpn-ios.template.json',
    output: 'config/sing-box/adblock-vpn-ios.json',
    build: buildIosConfig,
  },
];

async function main() {
  const res = await fetch(SUB_URL);
  if (!res.ok) throw new Error(`tải subscription thất bại: HTTP ${res.status}`);
  const sub = await res.json();

  const built: { job: (typeof JOBS)[number]; json: string; proxyCount: number }[] = [];
  try {
    for (const job of JOBS) {
      const template = JSON.parse(readFileSync(job.template, 'utf8'));
      const { config, proxyCount } = job.build(template, sub);
      const json = JSON.stringify(config, null, 2) + '\n';
      const tmp = `${job.output}.tmp`;
      writeFileSync(tmp, json);
      try {
        execFileSync('sing-box', ['check', '-c', tmp], { stdio: 'pipe' });
      } catch (e: any) {
        throw new Error(
          `sing-box check thất bại (${job.label}):\n${e.stderr?.toString() ?? e.message}`,
        );
      }
      built.push({ job, json, proxyCount });
    }
  } finally {
    for (const job of JOBS) rmSync(`${job.output}.tmp`, { force: true });
  }

  for (const { job, json, proxyCount } of built) {
    writeFileSync(job.output, json);
    console.log(`✅ ${job.output}: ${proxyCount} proxy, 0 endpoint`);
  }
}

main().catch((e) => {
  console.error(`❌ ${e.message}`);
  process.exit(1);
});
