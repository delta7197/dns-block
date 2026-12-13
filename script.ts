import { writeFileSync, existsSync, mkdirSync } from 'fs';
import { exec } from 'child_process';
import { promisify } from 'util';
import { dirname } from 'path';
import {
  mergeRuleLists,
  assertNoFetchErrors,
  assertSourceBodies,
} from './lib/adblock.ts';

// ✅ Convert exec to Promise for async/await usage
const execAsync = promisify(exec);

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
  'https://cdn.jsdelivr.net/gh/neodevpro/neodevhost@master/domain',
  'https://cdn.jsdelivr.net/gh/bigdargon/hostsVN@master/option/domain.txt',
  // 'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/anti.piracy.txt',
  // 'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/nsfw.txt',
]

const IOS_EXCLUDED = [
  /\/adblock\/tif\.txt$/,
  /\/adblock\/gambling\.txt$/,
  /\/neodevhost@[^/]+\/domain$/,
]

/**
 * Fetch data from multiple .txt URLs concurrently (parallel execution)
 */
async function fetchAllTxt(urls: string[]) {
  const promises = urls.map(async (url) => {
    try {
      const response = await fetch(url)
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`)
      }
      return { url, status: 'success' as const, data: await response.text() }
    } catch (error: any) {
      return { url, status: 'error' as const, error: error.message || String(error) }
    }
  })
  return Promise.all(promises)
}

/**
 * 🔽 Fetch in batches to avoid rate limiting when list > 50 links
 */
async function fetchInBatches(urls: string[], batchSize = 10) {
  const results = []
  for (let i = 0; i < urls.length; i += batchSize) {
    const batch = urls.slice(i, i + batchSize)
    results.push(...(await fetchAllTxt(batch)))
    console.log(`✅ Processed batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(urls.length / batchSize)}`)
  }
  return results
}

/**
 * 🎯 Execute sing-box rule-set convert command
 */
async function convertToSRS(inputFile: string, outputFile: string, type: string = 'adguard') {
  // ✅ Create output directory if it doesn't exist
  const outputDir = dirname(outputFile);
  if (!existsSync(outputDir)) {
    mkdirSync(outputDir, { recursive: true });
    console.log(`📁 Created directory: ${outputDir}`);
  }

  // ✅ Check if sing-box is available in PATH
  try {
    await execAsync('sing-box version');
  } catch {
    throw new Error('❌ `sing-box` command not found. Ensure it is installed and added to your system PATH.');
  }

  const command = `sing-box rule-set convert --type ${type} --output "${outputFile}" "${inputFile}"`;
  console.log(`⚙️  Executing: ${command}`);

  try {
    const { stdout, stderr } = await execAsync(command, { maxBuffer: 10 * 1024 * 1024 });
    if (stderr) console.warn(`⚠️  [sing-box] ${stderr.trim()}`);
    if (stdout) console.log(`✅ [sing-box] ${stdout.trim()}`);
    console.log(`🎉 Successfully converted: ${outputFile}`);
    return true;
  } catch (error: any) {
    console.error(`❌ Conversion failed: ${error.message}`);
    if (error.stdout) console.log(`📄 stdout: ${error.stdout}`);
    if (error.stderr) console.log(`📄 stderr: ${error.stderr}`);
    throw error;
  }
}

// 🚀 Main execution
async function main() {
  const linkList = [...AdblockFilterList];

  // 📁 Path configuration
  const TXT_FILE = 'adblock.txt';
  const SRS_FILE = 'srs/adblock.srs';
  const IOS_TXT_FILE = 'adblock-ios.txt';
  const IOS_SRS_FILE = 'srs/adblock-ios.srs';
  const RULE_TYPE = 'adguard';

  try {
    // 1️⃣ Fetch all links
    console.log(`🔄 Fetching ${linkList.length} links...`);
    const results = await fetchInBatches(linkList);
    
    const successItems = results.filter((r) => r.status === 'success');
    const errorItems = results.filter((r) => r.status === 'error');

    console.log(`✅ Success: ${successItems.length} | ❌ Failed: ${errorItems.length}`);
    if (errorItems.length > 0) {
      console.table(errorItems.slice(0, 5).map((e) => ({ url: e.url, reason: e.error })));
      if (errorItems.length > 5) console.log(`... and ${errorItems.length - 5} more errors`);
    }
    assertNoFetchErrors(errorItems);
    assertSourceBodies(successItems.map(({ url, data }) => ({ url, data })));

    // 2️⃣ Merge, clean & deduplicate lines
    const { lines: uniqueLines, total: originalCount, duplicates: removedDuplicates } =
      mergeRuleLists(successItems.map((item) => item.data ?? ''));

    console.log(`\n📦 Total original lines: ${originalCount}`);
    console.log(`🗑️ Duplicates removed: ${removedDuplicates}`);
    console.log(`✨ Unique lines remaining: ${uniqueLines.length}`);

    // 3️⃣ Save intermediate .txt file
    writeFileSync(TXT_FILE, uniqueLines.join('\n'), 'utf-8');
    console.log(`💾 Saved to: ${TXT_FILE}`);

    // 4️⃣ 🎯 Convert to .srs using sing-box CLI
    await convertToSRS(TXT_FILE, SRS_FILE, RULE_TYPE);

    // 5️⃣ iOS lite: bỏ các list nặng nhất để vừa giới hạn bộ nhớ Network Extension
    const iosItems = successItems.filter(
      (item) => !IOS_EXCLUDED.some((pattern) => pattern.test(item.url)),
    );
    const ios = mergeRuleLists(iosItems.map((item) => item.data ?? ''));
    console.log(
      `\n📱 iOS lite: ${ios.lines.length} dòng từ ${iosItems.length} nguồn`,
    );
    writeFileSync(IOS_TXT_FILE, ios.lines.join('\n'), 'utf-8');
    await convertToSRS(IOS_TXT_FILE, IOS_SRS_FILE, RULE_TYPE);

  } catch (error) {
    console.error('💥 Script terminated due to error:', error);
    process.exit(1);
  }
}

main();