# Thiết kế: cấu hình sing-box adblock + VPN

- Ngày: 2026-12-14
- Trạng thái: chờ duyệt
- Phạm vi: repo `delta7197/dns-block`

## 1. Mục đích

Repo đang có hai cấu hình song song:

- `config/clash/adblock-vpn.yml` — Clash/Mihomo: DNS fake-ip, proxy-provider `free-vpn`, 15 rule-provider chặn quảng cáo, `MATCH,VPN`.
- `config/sing-box/dns-adblock.json` — sing-box: chỉ chặn quảng cáo, không VPN.

Mục tiêu là có một cấu hình sing-box tương đương `adblock-vpn.yml`: chặn đúng bộ list đó, DNS fake-ip, và toàn bộ lưu lượng còn lại đi qua VPN — chạy độc lập bằng sing-box trên Windows, đồng thời sửa cấu hình sing-box cũ đang không còn hợp lệ.

## 2. Hiện trạng đã kiểm chứng

Máy đang dùng **sing-box 1.13.7** (winget có 1.14.9).

- `sing-box check -c config/sing-box/dns-adblock.json` **thất bại** vì hai lỗi độc lập:
  1. `legacy DNS fakeip options is deprecated in sing-box 1.12.0 and will be removed in sing-box 1.14.0`
  2. `legacy inbound fields are deprecated in sing-box 1.11.0 and removed in sing-box 1.13.0` (trường `sniff` / `sniff_override_destination` trên TUN inbound).
  3. `GSO option in tun is deprecated in sing-box 1.11.0 and removed in sing-box 1.12.0` (trường `gso` trên TUN inbound).
- sing-box **không có** proxy-provider/subscription native (đã kiểm tra docs cấu hình và release notes tới 1.15.0-beta.1). Không thể chuyển nguyên `proxy-providers` sang.
- Nguồn subscription `Au1rxx/free-vpn-subscriptions` có sẵn `output/singbox.json`: 1710 outbound (vless/vmess/hysteria2/ss/trojan/tuic + 2 group) và 293 endpoint WireGuard. File này **pass `sing-box check` 1.13.7**.
- `sing-box rule-set convert` (1.13.7) chỉ nhận `--type adguard`. Dòng domain trần, dòng hosts `0.0.0.0 domain`, và `||domain^` cho ra cùng một rule-set, nên gộp được list thuần domain của neodevhost/bigdargon vào cùng file.
- `geosite-category-ads-all.srs` có sẵn tại `SagerNet/sing-geosite` (nhánh `rule-set`), dùng được làm rule-set remote.
- Toàn bộ 14 rule-provider trong `adblock-vpn.yml` đều `REJECT`, nên gộp thành một `.srs` không đổi hành vi.

## 3. Mục tiêu

1. `config/sing-box/adblock-vpn.json` hợp lệ với `sing-box check` 1.13.7 và chạy được: TUN, DNS fake-ip, chặn 14 list + `category-ads-all`, mặc định route qua VPN.
2. Script build tái tạo được file trên từ template + subscription, không cần sửa tay.
3. `config/sing-box/dns-adblock.json` được migrate sang DNS format mới và bỏ các trường inbound legacy — không còn lỗi.
4. `srs/` chứa đủ bộ list như bản Clash (thêm `gambling`, `social`, `neo`, `bigdargon`).

## 4. Không làm (non-goals)

- Không viết converter Clash → sing-box (nguồn đã có định dạng sing-box native).
- Không tự động cập nhật định kỳ (không GitHub Actions/cron). Cấu hình sinh ra là ảnh chụp tại thời điểm build; muốn cập nhật node thì chạy lại script.
- Không mở DNS server cho LAN (sing-box không có DNS inbound); chỉ dùng TUN.
- Không tách `.srs` theo từng list (mọi list đều REJECT).
- Không sửa `config/clash/adblock-vpn.yml`.

## 5. Ràng buộc

- Target sing-box 1.13.7; tránh các trường đã deprecated để không vỡ khi lên 1.14 (`dns.fakeip` legacy, `independent_cache`, `sniff` trên inbound). `download_detour` cho rule-set vẫn dùng được ở 1.13 nhưng sẽ bị bỏ ở 1.16 — ghi chú lại, chưa đổi.
- Đã kiểm chứng config đích trên cả 1.13.7 và 1.14.9 (bản portable tải từ GitHub release): cả hai `sing-box check` đều pass; `download_detour` vẫn hoạt động; `store_rdrc` bị cảnh báo deprecated ở 1.14 nên bỏ khỏi `cache_file`.
- Không thêm dependency npm mới; script dùng `fetch` và `fs` có sẵn.
- Config sinh ra được commit vào repo (người dùng chọn phương án A), kích thước ~1 MB / ~37k dòng.
- `sing-box check` phải pass trước khi ghi file cuối.

## 6. Phương án đã cân nhắc

| | Cách làm | Đánh đổi |
|---|---|---|
| **A (chọn)** | Script tải `singbox.json`, ghép với template tĩnh, xuất một file `adblock-vpn.json` hoàn chỉnh và commit | Một file tải về là chạy được; đổi lại config là ảnh chụp, phải chạy lại script khi muốn cập nhật node; file ~1 MB trong git |
| B | Sing-box chỉ làm DNS/adblock, VPN để Clash | Đơn giản nhưng không thay thế được `adblock-vpn.yml` |
| C | Tách `outbounds.json` sinh ra lúc build, không commit, chạy `sing-box run -c base.json -c outbounds.json` | Repo sạch, nhưng GUI client không ghép nhiều file; người dùng phải tự build |

Chọn **A** vì cần một file duy nhất dùng được ngay, và nguồn đã có sẵn định dạng sing-box nên không phải viết converter.

## 7. Thiết kế chi tiết

### 7.1 File thay đổi

| File | Việc |
|---|---|
| `config/sing-box/adblock-vpn.template.json` | Mới. Phần tĩnh: `log`, `dns`, `inbounds`, `route`, `experimental`; `endpoints: []`, `outbounds: []` là chỗ script điền vào. |
| `config/sing-box/adblock-vpn.json` | Mới, sinh ra bởi script, commit. |
| `build-singbox.ts` | Mới. Tải subscription, ghép template, validate, ghi output. |
| `script.ts` | Sửa: thêm 4 nguồn list; đổi output sang `srs/adblock.srs`, file trung gian `adblock.txt`. |
| `config/sing-box/dns-adblock.json` | Sửa: DNS format mới, bỏ `sniff`/`sniff_override_destination` khỏi TUN, dùng URL srs mới, giữ `final: DIRECT`. |
| `package.json` | Thêm `build:singbox`, `build:all`. Giữ `build` = build srs. |
| `srs/adblock.srs` | Sinh ra, thay cho `srs/hagezi/adblock-hagezi.srs` (xóa file cũ và thư mục rỗng). |

### 7.2 DNS (format mới, bắt buộc cho 1.13+)

```json
"dns": {
  "servers": [
    { "type": "local", "tag": "dns-local" },
    { "type": "https", "tag": "dns-direct", "server": "1.1.1.1", "detour": "DIRECT" },
    { "type": "https", "tag": "dns-proxy", "server": "1.1.1.1", "detour": "VPN" },
    { "type": "fakeip", "tag": "dns-fakeip", "inet4_range": "198.18.0.0/16", "inet6_range": "fc00::/18" }
  ],
  "rules": [
    { "domain_suffix": [".lan", ".local", "msftncsi.com", "msftconnecttest.com",
        "localhost.ptlogin2.qq.com", "localhost.sec.qq.com", "localhost.work.weixin.qq.com"],
      "server": "dns-local" },
    { "domain_regex": ["^time\\..*\\.com$", "^ntp\\..*\\.com$"], "server": "dns-local" },
    { "query_type": ["A", "AAAA"], "server": "dns-fakeip" }
  ],
  "final": "dns-proxy",
  "strategy": "prefer_ipv4"
}
```

- `dns-local` thay cho `fake-ip-filter` của Clash: các domain này trả IP thật.
- `dns-direct` (detour DIRECT) là resolver bootstrap cho domain của node VPN và cho `route.default_domain_resolver`, tương ứng `proxy-server-nameserver`.
- `dns-proxy` đi qua `VPN`, tương ứng `nameserver` + `respect-rules: true`.
- FakeIP range giữ như cấu hình cũ (`198.18.0.0/16`, `fc00::/18`). Bỏ `dns.fakeip` legacy và `independent_cache`.

### 7.3 Inbound TUN

```json
{
  "type": "tun", "tag": "tun-in",
  "address": ["172.19.0.1/30", "fdfe:dcba:9876::1/126"],
  "mtu": 1500,
  "auto_route": true,
  "platform": { "http_proxy": { "enabled": false } }
}
```

- Bỏ `sniff`/`sniff_override_destination` (đã bị xóa ở 1.13); thay bằng rule `action: "sniff"` trong `route.rules`.
- Thêm `auto_route: true` — cấu hình cũ thiếu, nên TUN không bắt được traffic. Không bật `strict_route` để tránh lỗi VirtualBox.

### 7.4 Route

```json
"route": {
  "auto_detect_interface": true,
  "default_domain_resolver": "dns-direct",
  "rule_set": [
    { "type": "remote", "tag": "adblock", "format": "binary",
      "url": "https://cdn.jsdelivr.net/gh/delta7197/dns-block@master/srs/adblock.srs",
      "download_detour": "DIRECT", "update_interval": "24h" },
    { "type": "remote", "tag": "geosite-ads", "format": "binary",
      "url": "https://cdn.jsdelivr.net/gh/SagerNet/sing-geosite@rule-set/geosite-category-ads-all.srs",
      "download_detour": "DIRECT", "update_interval": "24h" }
  ],
  "rules": [
    { "action": "sniff" },
    { "protocol": "dns", "action": "hijack-dns" },
    { "rule_set": ["adblock", "geosite-ads"], "action": "reject" },
    { "ip_is_private": true, "action": "route", "outbound": "DIRECT" }
  ],
  "final": "VPN"
}
```

- `geosite-ads` thay `GEOSITE,category-ads-all`.
- `adblock` là file gộp 14 list (xem 7.6).
- `final: VPN` thay `MATCH,VPN`.

### 7.5 Experimental

```json
"experimental": {
  "cache_file": { "enabled": true, "store_fakeip": true },
  "clash_api": { "external_controller": "127.0.0.1:9090" }
}
```

- Giữ `cache_file` nhưng bỏ `store_rdrc` (deprecated ở 1.14).
- Thêm `clash_api` vì selector chỉ đổi được qua Clash API; chỉ bind localhost, không secret.

### 7.6 Build `.srs`

`script.ts` giữ nguyên luồng tải → gộp → dedupe → `sing-box rule-set convert --type adguard`. Sửa `AdblockFilterList` cho khớp bản Clash:

- đổi `adblock/pro.plus.txt` (Pro++) → `adblock/pro.txt` (Pro);
- thêm `adblock/gambling.txt`, `adblock/social.txt`;
- thêm `https://cdn.jsdelivr.net/gh/neodevpro/neodevhost@master/domain`;
- thêm `https://cdn.jsdelivr.net/gh/bigdargon/hostsVN@master/option/domain.txt`.

Giữ `anti.piracy` và `nsfw` ở dạng comment (bản Clash cũng không bật).

Trước khi convert, chuẩn hóa dòng domain trần (neo, bigdargon) thành `||domain^` để khớp ngữ nghĩa chặn cả subdomain của `behavior: domain` bên Clash; sau đó mới dedupe. Comment `!`/`#` được bỏ qua.

Đã đo thử với đủ 14 nguồn: ~2.03 triệu dòng, `.srs` ~13.6 MB (dưới hạn 20 MB/file của jsDelivr). Output `srs/adblock.srs`; file trung gian `adblock.txt` (đang bị `.gitignore` che bởi `*.txt`).

### 7.7 Ghép subscription (`build-singbox.ts`)

1. Tải `https://cdn.jsdelivr.net/gh/Au1rxx/free-vpn-subscriptions@main/output/singbox.json`.
2. Tách `proxies` = outbound có `type` không thuộc `selector`/`urltest`/`direct`/`block`; bỏ outbound `direct` của subscription và tự thêm `DIRECT` của mình; giữ `endpoints` nguyên vẹn.
3. Đổi tên group: urltest `auto` → `VPN Auto`; selector `select` → `VPN`.
4. Dựng lại group:
   - `VPN Auto` (urltest): toàn bộ tag proxy + endpoint (không gồm `DIRECT`), `url: https://www.gstatic.com/generate_204`, `interval: 5m`, `tolerance: 100`.
   - `VPN` (selector): `["VPN Auto", "DIRECT", ...toàn bộ proxy + endpoint]`, `default: "VPN Auto"`.
5. `outbounds` cuối = 1707 proxy + `DIRECT` + `VPN Auto` + `VPN` = 1710; `endpoints` = 293 của subscription.
6. Ghép vào template, ghi file tạm, chạy `sing-box check`; chỉ khi pass mới ghi `config/sing-box/adblock-vpn.json` (2-space indent).
7. Nếu file nguồn thiếu group/proxies hoặc check fail → dừng với thông báo rõ, không ghi đè output cũ.

### 7.8 `dns-adblock.json`

Cùng DNS format mới nhưng không có VPN: servers gồm `dns-local`, `dns-direct` (DoH 1.1.1.1, `detour: "DIRECT"`), `dns-fakeip`; `dns.final: "dns-direct"`; `route.default_domain_resolver: "dns-direct"`; không có `dns-proxy`. Cùng rule-set `adblock` + `geosite-ads`, TUN đã sửa (bỏ `gso`, `sniff`), `route.final: DIRECT`, không có clash_api. Đây là profile "chặn quảng cáo, không VPN".

## 8. Kiểm chứng

```bash
pnpm build        # sinh srs/adblock.srs, in số dòng/nguồn lỗi
pnpm build:singbox
sing-box check -c config/sing-box/adblock-vpn.json
sing-box check -c config/sing-box/dns-adblock.json
```

- Kỳ vọng: cả hai `check` exit 0 trên 1.13.7 và 1.14.9; `adblock-vpn.json` có 1710 outbound + 293 endpoint; group `VPN`/`VPN Auto` đúng thành viên; không còn cảnh báo deprecated (trừ `download_detour` nếu 1.14 cảnh báo).
- Không tự chạy `sing-box run` vì sẽ đổi route/TUN của máy; người dùng tự chạy khi muốn.

## 9. Rủi ro & lưu ý

- `.srs` gộp ~13.6 MB. jsDelivr giới hạn 20 MB/file nên vẫn chạy, nhưng phải push `srs/adblock.srs` lên `master` thì config mới thấy list mới; jsDelivr có thể cache trễ vài giờ, và `sing-box check` không phát hiện URL 404. Nếu jsDelivr từ chối file lớn, cần chọn nguồn host khác.
- Đã loại outbound `direct` của subscription khỏi nhóm VPN; nếu quên, urltest sẽ chọn DIRECT và toàn bộ traffic đi vòng VPN.
- Node free và WireGuard endpoint là dữ liệu công khai của subscription; commit vào repo không tạo thêm lộ lọt, nhưng file rất lớn và thay đổi mỗi lần build.
- Urltest 2000 thành viên ping mỗi 5 phút — giống bản Clash provider, nhưng nặng hơn nếu chạy máy yếu.
- Subscription đổi schema sẽ làm script fail; thông báo lỗi phải chỉ rõ bước.
- `download_detour` sẽ bị bỏ ở sing-box 1.16; khi đó chuyển sang `http_clients`.
- Nếu người dùng cần DNS cho thiết bị khác trong LAN, sing-box không đáp ứng được — phải giữ Clash hoặc dùng AdGuard Home.

## 10. Việc để builder tự quyết

- Thứ tự thành viên trong `VPN` (giữ thứ tự nguồn hay nhóm theo protocol).
- Định dạng log lỗi của script, tên file tạm, và cách dọn file tạm.
- Có giữ `log` trong template hay thêm cấu hình log riêng.
- Viết README ngắn hay không (không bắt buộc).

## 11. Bổ sung: profile iOS (2026-12-14)

Test trên sing-box iOS cho thấy Network Extension bị jetsam kill vì bộ nhớ. Đo thực tế (private memory, sing-box 1.13.7):

- Config đầy đủ: 496 MB; riêng 324 WireGuard endpoint chiếm 405 MB.
- `dns-adblock.json` (srs 1.9M rule): 47 MB — sát ngưỡng ~50 MB của Network Extension.
- Bỏ endpoint + selector-only + srs lite (282k rule): 26 MB (`dns-adblock-ios`) và 35 MB (`adblock-vpn-ios`).

Quyết định:

- Bỏ `endpoints` khỏi **mọi** config (bản Clash cũng không dùng WARP endpoint), thay bằng 0 endpoint.
- Thêm `srs/adblock-ios.srs`: bỏ `tif`, `gambling`, `neodevhost` (các list nặng nhất), còn 11 nguồn ~2 MB.
- Thêm `config/sing-box/adblock-vpn-ios.json` (không endpoint, không urltest, selector `VPN` mặc định proxy đầu, không `clash_api`) và `dns-adblock-ios.json`.
- Rule-set vẫn là remote; tải rule-set lỗi là FATAL lúc start, nên phải push `srs/adblock-ios.srs` và config lên `master` trước khi import.

## 12. Chốt danh sách theo Hagezi CHEATSHEET (2026-12-14, Pro++)

Mục này thay thế các lựa chọn list ở §7.6 và số đo iOS ở §11.

- Chỉ dùng **một** tier Multi: nâng Pro → **Pro++**. Pro++ đã bao **đầy đủ** Fake và Pop-Up Ads, nên bỏ `fake.txt` và `popupads.txt` (không mất coverage).
- Bỏ `social` và `nsfw` (content filter, người dùng không muốn).
- Bù coverage bằng **native tracker**: Pro chỉ bao một phần nhóm này.
- iOS dùng bản **Mini** cho TIF và Gambling để giữ bộ nhớ; TIF Mini mang theo toàn bộ list Fake.

**Desktop (13 nguồn):** `pro.plus`, `tif`, `gambling`, `doh-vpn-proxy-bypass`, `nosafesearch`, `dyndns`, `hoster`, `urlshortener`, `spam-tlds-adblock`, neodevhost, bigdargon, `native.apple`, `native.winoffice`.

**iOS (11 nguồn):** `pro.plus`, `tif.mini`, `gambling.mini`, `doh-vpn-proxy-bypass`, `nosafesearch`, `dyndns`, `hoster`, `urlshortener`, `spam-tlds-adblock`, bigdargon, `native.apple`.

Đo lại (sing-box 1.13.7): desktop `.srs` 12.0 MB / 1.897M rule; iOS `.srs` 3.0 MB / 433k rule, peak **40–41 MB** — dưới ngưỡng ~50 MB của Network Extension.

## 13. Chuyển sang `http_clients` (2026-12-14)

`download_detour` bị deprecated ở sing-box 1.14.0 và sẽ bị xóa ở 1.16.0. Đã thay bằng:

- Top-level `"http_clients": [{ "tag": "direct" }]` — **không** đặt `detour` (detour tới direct rỗng gây FATAL `detour to an empty direct outbound makes no sense`).
- Mỗi rule-set remote dùng `"http_client": "direct"` thay `"download_detour": "DIRECT"`.

Hệ quả: config yêu cầu sing-box **1.14+**; 1.13.7 báo `unknown field "http_clients"`. Máy Windows đã nâng lên 1.14.9 (winget), iOS đang dùng 1.14.

Kiểm chứng: 18/18 test pass; cả 4 config `sing-box check` 1.14.9 exit 0, không còn cảnh báo deprecated; config iOS start bình thường với rule-set remote.
