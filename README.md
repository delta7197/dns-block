# dns-block

Bộ cấu hình **sing-box** để chặn quảng cáo/tracker và định tuyến qua VPN, kèm script sinh rule-set từ [Hagezi DNS Blocklists](https://github.com/hagezi/dns-blocklists) và một số nguồn khác.

Có hai profile:

- **Desktop** — đầy đủ list, có `VPN Auto` (urltest) và Clash API để đổi node.
- **iOS** — bản rút gọn cho Network Extension: không WireGuard endpoint, không urltest, list Mini cho TIF/Gambling; bộ nhớ thực đo ~40 MB (giới hạn của iOS ~50 MB).

## Có gì trong repo

| Đường dẫn | Mô tả |
|---|---|
| `config/sing-box/adblock-vpn.json` | Config desktop: chặn quảng cáo + VPN. **File sinh tự động**, đừng sửa tay. |
| `config/sing-box/dns-adblock.json` | Config desktop: chỉ chặn quảng cáo, không VPN. |
| `config/sing-box/adblock-vpn-ios.json` | Config iOS: chặn quảng cáo + VPN, bản nhẹ. **File sinh tự động**. |
| `config/sing-box/dns-adblock-ios.json` | Config iOS: chỉ chặn quảng cáo. |
| `config/sing-box/*.template.json` | Template tĩnh (DNS, TUN, route) để script ghép outbound vào. |
| `srs/adblock.srs` | Rule-set gộp cho desktop (~12 MB). |
| `srs/adblock-ios.srs` | Rule-set gộp cho iOS (~3 MB). |
| `script.ts` | Tải list, gộp, chuẩn hóa, sinh 2 file `.srs`. |
| `build-singbox.ts` | Tải subscription VPN, ghép template, sinh config desktop + iOS. |
| `lib/adblock.ts` | Chuẩn hóa domain/hosts, dedupe, kiểm tra nguồn tải. |
| `lib/singbox.ts` | Dựng group `VPN`/`VPN Auto`, bỏ endpoint, kiểm tra schema. |
| `tests/` | Test bằng `node:test` (Node 24 chạy TypeScript trực tiếp). |
| `jsdelivr-urls.txt` | Danh sách URL jsDelivr để purge cache (file local, bị `.gitignore`). |

## Yêu cầu

- Node.js 22+ (đã test 24.22) và pnpm.
- sing-box **1.14+** (đã test 1.14.9). Bản 1.13 không còn hỗ trợ vì config dùng `http_clients` thay cho `download_detour` đã deprecated.
- Windows nếu dùng `pnpm setup` (cài sing-box qua winget); các lệnh còn lại chạy được trên macOS/Linux.

## Cài đặt và build

```bash
pnpm install
pnpm setup          # Windows: cài sing-box qua winget (bỏ qua nếu đã có)
pnpm build          # tải list -> srs/adblock.srs + srs/adblock-ios.srs
pnpm build:singbox  # tải subscription VPN -> 2 config adblock-vpn*.json
pnpm test           # chạy toàn bộ test
```

Hoặc chạy cả hai bước build:

```bash
pnpm build:all
```

`pnpm build:singbox` sẽ chạy `sing-box check` trên file tạm trước khi ghi output; nếu check fail, file cũ được giữ nguyên.

## Dùng trên desktop

Import một trong hai URL (sing-box CLI hoặc GUI hỗ trợ remote config):

```
https://cdn.jsdelivr.net/gh/delta7197/dns-block@master/config/sing-box/adblock-vpn.json
https://cdn.jsdelivr.net/gh/delta7197/dns-block@master/config/sing-box/dns-adblock.json
```

- `adblock-vpn.json` bật TUN, DNS fake-ip và đẩy lưu lượng còn lại qua `VPN`.
- Đổi node qua Clash API `http://127.0.0.1:9090` (selector `VPN`, urltest `VPN Auto`).
- Cần quyền admin/root để tạo TUN.

## Dùng trên iOS

Dùng bản `-ios`:

```
https://cdn.jsdelivr.net/gh/delta7197/dns-block@master/config/sing-box/adblock-vpn-ios.json
https://cdn.jsdelivr.net/gh/delta7197/dns-block@master/config/sing-box/dns-adblock-ios.json
```

- Không có urltest; node mặc định là proxy đầu tiên, đổi node trong mục outbound của app.
- Không có Clash API và không có WireGuard endpoint — đây là các thứ từng làm extension vượt giới hạn bộ nhớ.
- Bản iOS dùng `tif.mini` + `gambling.mini` thay cho bản full.

## Danh sách chặn

Chỉ dùng **một** tier Multi của Hagezi (Pro++). Các list còn lại là add-on.

| Nguồn | Desktop | iOS |
|---|:---:|:---:|
| Hagezi Multi **Pro++** (`pro.plus`) | ✅ | ✅ |
| Hagezi **TIF** | ✅ full | ✅ Mini |
| Hagezi **Gambling** | ✅ full | ✅ Mini |
| Hagezi DoH/VPN/Proxy Bypass Full | ✅ | ✅ |
| Hagezi NoSafeSearch | ✅ | ✅ |
| Hagezi Dynamic DNS | ✅ | ✅ |
| Hagezi Badware Hoster | ✅ | ✅ |
| Hagezi URL Shortener | ✅ | ✅ |
| Hagezi Most Abused TLDs | ✅ | ✅ |
| Hagezi Native Tracker — Apple | ✅ | ✅ |
| Hagezi Native Tracker — Windows/Office | ✅ | ❌ |
| neodevhost | ✅ | ❌ |
| bigdargon (hostsVN) | ✅ | ✅ |
| geosite `category-ads-all` | ✅ | ✅ |

Fake và Pop-Up Ads **không** cần list riêng vì đã nằm đầy đủ trong Pro++. `social` và `nsfw` không dùng.

## Quy trình cập nhật

1. Sửa danh sách trong `script.ts` (`AdblockFilterList` cho desktop, `IosAdblockFilterList` cho iOS).
2. `pnpm build` — tải list mới và sinh lại 2 file `.srs`.
3. `pnpm build:singbox` — sinh lại config (số node có thể đổi vì subscription cập nhật liên tục).
4. `pnpm test` và `sing-box check -c <config>`.
5. Commit và **push** — rule-set và config đều được tải từ `@master` qua jsDelivr.
6. Purge cache jsDelivr cho các URL trong `jsdelivr-urls.txt` (đặc biệt 2 file `.srs` và 4 config).
7. Trong app, xóa/re-import profile để tải bản mới.

## Lưu ý

- **Tải rule-set lỗi là FATAL lúc start.** `sing-box check` không phát hiện URL 404, nên phải push `srs/*.srs` trước khi dùng config ở máy khác.
- jsDelivr cache `@master` có thể trễ vài giờ. Cần test ngay thì dùng URL theo commit: `...@<commit-hash>/config/...`.
- Pro++ chặn một số domain referral. Nếu site bị hỏng, đổi `pro.plus.txt` → `pro.txt` trong `script.ts` rồi build lại.
- Config sinh ra chứa toàn bộ node của subscription công khai (không phải secret của bạn), nên file khá lớn; desktop ~1 MB, iOS ~700 KB.
- Đừng sửa `config/sing-box/adblock-vpn*.json` trực tiếp — sửa template rồi chạy `pnpm build:singbox`.

## Nguồn dữ liệu

- [hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists) — list chính, xem `CHEATSHEET.md` để chọn tier/add-on.
- [neodevpro/neodevhost](https://github.com/neodevpro/neodevhost), [bigdargon/hostsVN](https://github.com/bigdargon/hostsVN) — list bổ sung.
- [Au1rxx/free-vpn-subscriptions](https://github.com/Au1rxx/free-vpn-subscriptions) — nguồn node VPN miễn phí (định dạng sing-box).
- [SagerNet/sing-geosite](https://github.com/SagerNet/sing-geosite) — `category-ads-all`.
