# tencent-weixin-openclaw-weixin

This directory contains downloaded and extracted npm packages for analysis. Packages are obtained via `npm pack` or direct registry download, then extracted locally.

## Directory Structure

```
.
├── CLAUDE.md                                    # This file
├── README.md                                    # Architecture analysis (v1.0.2)
├── docs/                                        # Version diff SVGs, additional docs
│
├── tencent-weixin-openclaw-weixin-1.0.2/        # Extracted package (old version)
├── tencent-weixin-openclaw-weixin-1.0.2.tgz    # Original tarball
│
├── tencent-weixin-openclaw-weixin-2.1.1/        # Extracted package
├── tencent-weixin-openclaw-weixin-2.1.1.tgz
│
├── tencent-weixin-openclaw-weixin-2.4.2/        # Extracted package (package/ subdirectory)
├── tencent-weixin-openclaw-weixin-2.4.2.tgz
│
├── tencent-weixin-openclaw-weixin-2.4.4/        # Extracted package
├── tencent-weixin-openclaw-weixin-2.4.4.tgz
│
├── tencent-weixin-openclaw-weixin-2.4.6/        # Extracted package
├── tencent-weixin-openclaw-weixin-2.4.6.tgz
│
├── tencent-weixin-openclaw-weixin-2.4.9/        # Extracted package
├── tencent-weixin-openclaw-weixin-2.4.9.tgz
│
├── tencent-weixin-openclaw-weixin-2.4.10/       # Extracted package (latest stable)
├── tencent-weixin-openclaw-weixin-2.4.10.tgz
│
├── tencent-weixin-openclaw-weixin-3.0.0-beta-1/ # Extracted package (beta dist-tag)
├── tencent-weixin-openclaw-weixin-3.0.0-beta-1.tgz
│
├── tencent-weixin-openclaw-weixin-cli-1.0.2/   # CLI installer package (old)
├── tencent-weixin-openclaw-weixin-cli-1.0.2.tgz
├── tencent-weixin-openclaw-weixin-cli-2.1.4/   # CLI installer package (latest)
└── tencent-weixin-openclaw-weixin-cli-2.1.4.tgz
```

## Packages

### `@tencent-weixin/openclaw-weixin`

- **npm registry name**: `@tencent-weixin/openclaw-weixin`
- **Purpose**: OpenClaw framework channel plugin — adapts WeChat's private protocol to OpenClaw's standard HTTP JSON API
- **Versions present**: 1.0.2 (old), 2.1.1, 2.4.2, 2.4.4, 2.4.6, 2.4.9, **2.4.10 (latest stable)**, **3.0.0-beta-1 (beta)**
- **Registry history** (as of 2026-12-05): 1.0.0, 1.0.1, 1.0.2, 1.0.3, 2.0.1, 2.1.1–2.1.10, 2.3.1, 2.4.1–2.4.6, 2.4.7, 2.4.8, 2.4.9-beta.0, 2.4.9, 2.4.10, 3.0.0-beta-0, 3.0.0-beta-1. Dist-tags: `latest`=2.4.10, `beta`=3.0.0-beta-1, `legacy`=1.0.3. See [v2.4.6→v2.4.9](.sdlc/docs/v2.4.6-v2.4.9-comparison.md) and [v2.4.9→v2.4.10→v3.0.0-beta-1](.sdlc/docs/v2.4.9-v2.4.10-v3.0.0-beta-1-comparison.md).
- **Official git repo**: https://github.com/Tencent/openclaw-weixin (tags `v2.4.2`…`v3.0.0-beta-1`).

2.4.10 is wire-identical to 2.4.9 (host-SDK compat only). The `3.0.0-beta-1/` directory is the primary analysis target for new protocol work (PIN verify, real-name bind, inbound journal/batching). Key files:
- `index.ts` — plugin entry point
- `src/channel.ts` — ChannelPlugin interface implementation
- `src/api/` — HTTP communication layer
- `src/auth/` — QR code login, multi-account management
- `src/messaging/` — inbound/outbound message handling
- `src/monitor/monitor.ts` — long-polling loop
- `src/cdn/` — AES-128-ECB encryption, CDN upload
- `src/media/` — media transcoding (SILK audio)
- `src/storage/` — sync cursor persistence
- `openclaw.plugin.json` — plugin metadata

### `@tencent-weixin/openclaw-weixin-cli`

- **npm registry name**: `@tencent-weixin/openclaw-weixin-cli`
- **Purpose**: Lightweight installer CLI (`weixin-installer` binary)
- **Versions present**: 1.0.2 (old), **2.1.4 (latest; unchanged as of 2026-12-05)**
- Since 2.1.4: version-aware install — detects host `openclaw --version`, picks a compatible plugin dist-tag via
  `lib/compat.mjs`'s `COMPAT_MATRIX` (plugin v1 → OpenClaw `>=2026.3.0 <2026.3.22`; plugin v2 → `>=2026.3.22`), and
  patches two known host bugs with targeted, version-gated symlinks (jiti resolution on 2026.3.22–23; plugin
  catalog discovery on 2026.5.2–<2026.5.12). See [CLI section of the comparison doc](.sdlc/docs/v2.4.6-v2.4.9-comparison.md).
- Single entry file: `cli.mjs`, plus new `lib/compat.mjs` and `lib/version-check.mjs`

## How to Download New Versions

```bash
# Download latest version of main package
npm pack @tencent-weixin/openclaw-weixin
tar xzf tencent-weixin-openclaw-weixin-<version>.tgz -C tencent-weixin-openclaw-weixin-<version>/

# Or download a specific version
npm pack @tencent-weixin/openclaw-weixin@2.2.0
tar xzf tencent-weixin-openclaw-weixin-2.2.0.tgz -C tencent-weixin-openclaw-weixin-2.2.0/

# Download CLI package
npm pack @tencent-weixin/openclaw-weixin-cli
tar xzf tencent-weixin-openclaw-weixin-cli-<version>.tgz -C tencent-weixin-openclaw-weixin-cli-<version>/
```

Note: `npm pack` downloads to a `.tgz` and extracts into a `package/` subdirectory. Rename/move accordingly.

## Analysis Notes

See [README.md](README.md) for in-depth architecture analysis of v1.0.2.

Key architectural concepts:
- **Long polling**: `ilink/bot/getupdates` with 35s timeout, cursor-based incremental sync
- **Auth**: QR code scan → `bot_token` → Bearer token in all API requests
- **Context token**: Per-message token that must be echoed back when replying
- **Run ID**: Per-reply UUID tracking all outbound messages in a single conversation turn (since 2.4.4)
- **Tool call progress**: Structured TOOL_CALL_START/RESULT messages for real-time tool status (since 2.4.4)
- **Media**: AES-128-ECB encrypted uploads to CDN (`https://novac2c.cdn.weixin.qq.com/c2c`)
- **API base URL**: `https://ilinkai.weixin.qq.com`
- **Stale token**: errcode `-14` means the bot token is stale/expired → 1-hour pause (`SESSION_PAUSE_DURATION_MS = 60 * 60 * 1000`) before retrying. Constant renamed `SESSION_EXPIRED_ERRCODE` → `STALE_TOKEN_ERRCODE` in 2.4.5.
- **Network error classification**: `classifyFetchError` (since 2.4.5) categorizes fetch-level failures into `dns` / `tcp` / `tls` / `timeout` / `unknown` for structured logging.
- **sendMessage validation** (since 2.4.5): `sendMessage` parses `SendMessageResp` (`ret` / `errmsg`) and throws on non-zero `ret`, instead of silently fire-and-forget.
- **Account storage**: `~/.openclaw/openclaw-weixin/accounts/{accountId}.json`
- **Minimum host version**: `openclaw >= 2026.5.12` (raised from `2026.3.22` in 2.4.5/2.4.6).
- **Quote reconstruction** (since 2.4.9-beta.0): newer WeChat clients send ID-only quotes (`svr_id` + optional `partial_text` sub-range) instead of inline content. `src/messaging/quote-store.ts` is a SQLite-backed (`node:sqlite`, requires **Node ≥22.13.0**), per-account/per-conversation cache at `<stateDir>/openclaw-weixin/ref-messages.sqlite` that stores recent inbound/outbound message bodies + media paths so quotes can be resolved on lookup. Configurable via new `channels["openclaw-weixin"].quoteCache` block (`enabled`, `retentionDays`, `maxMessagesPerAccount`, `mediaRetentionDays`, `maxMediaBytesPerAccount`, `maxSingleMediaBytes`). Degrades to disabled (no in-memory fallback) if `node:sqlite` is unavailable; cache failures never block message delivery. `src/messaging/partial-quote.ts` resolves highlighted sub-ranges of a quoted message via `partial_text`.
- **Lossless uint64 message IDs** (since 2.4.9-beta.0): `parseWeixinApiJson` in `src/api/api.ts` quotes `message_id`/`msg_id`/`svr_id` before `JSON.parse`, so large message IDs survive as strings instead of losing precision as JS numbers. `api/types.ts` `message_id` changed `number` → `string`.
- **2026.9.x dispatch compat fix** (2.4.9): `src/messaging/dispatch-options.ts`'s `withPublishedModelRuntime()` wraps `dispatchReplyFromConfig` calls with `usePublishedModelRuntime: true` — OpenClaw 2026.9.x was rejecting the legacy dispatch path and dropping inbound messages (`PreparedModelCatalogConfigReplacedError`, #311/#312).
- **Phone-PIN bind check** (2.3.1 flow, mandatory soon per 3.0.0-beta notes): any `get_qrcode_status` status containing `need_verifycode` (incl. `confirmed_but_need_verifycode` since 3.0.0-beta) → prompt for the digits on the phone and re-poll with `&verify_code=`; `verify_code_blocked` → refresh the QR. `verifyPin=true` sends `bot_spam_business_data` = base64(`{"verify_pin":1}`) in the `get_bot_qrcode` POST body to force it.
- **Real-name bind** (3.0.0-beta, off by default): binding someone else's bot first gets a `bot_spam_ticket` from `https://weixin110.qq.com/security/acct/botrealnameverifycgi` (`step=get_auth_url` / `query_auth_result`) and passes it in the `get_bot_qrcode` body.
- **routeTag**: `SKRouteTag` header; since 3.0.0-beta also `_cradle_hostname=g<routeTag>` on every API URL.
- **CLI metadata registration mode**: `index.ts` skips `assertHostCompatibility` when `api.registrationMode === "cli-metadata"`, so metadata-introspection tooling doesn't hard-fail against a non-running host.

## Version Comparison

When analyzing a new version, compare against the previous by:

```bash
diff -rq --exclude='*.json' \
  tencent-weixin-openclaw-weixin-2.1.1/src \
  tencent-weixin-openclaw-weixin-<new>/src
```

Also check `CHANGELOG.md` and `CHANGELOG.zh_CN.md` in the new package root.
