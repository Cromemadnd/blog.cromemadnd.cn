# 增量发布到 Cloudflare Workers Static Assets

这套方案以**单容器 Node.js 发布器**直接作为 **CouchDB 客户端**消费 Obsidian Self-hosted LiveSync 的 `_changes` 长轮询流（原生支持明文、V1/V2/V3/HKDF E2EE 解密、路径反混淆与分块重组），在本地缓存并自动 GC Markdown/HTML AST，生成静态快照后**直连 Cloudflare Workers Assets Direct Upload REST API** 按内容哈希增量上传并原子发布。无需第三方 `livesync-bridge` 容器、`wrangler` 子进程、R2、D1 或 Tunnel。

```text
Obsidian → Self-hosted LiveSync → CouchDB
                                     ↓ (_changes longpoll + 原生 HKDF/E2EE 解密)
                        Static Publisher（单容器 Node.js）
                     SQLite WAL AST 缓存 + 自动 GC → 静态快照
                                     ↓
                  Cloudflare Assets Direct Upload REST API（增量上传 + 原子发布）
                                     ↓
                                   浏览器
```

## 部署配置入口

Worker 目标配置保留在 `apps/static/wrangler.jsonc`（读取 `name`、`compatibility_date`、`assets` 路由策略，以及本地 `pnpm static:preview`）。生产发布不再启动 `wrangler` 子进程，直接读取该配置并调用 Cloudflare REST API。

## 本地构建与验证

要求 Node.js >= 22.13、pnpm 10.11.1、Git。正式容器固定使用 Node.js 24（非 root `node` 用户运行）。

```bash
pnpm install --frozen-lockfile
pnpm static:prepare
pnpm static:check
pnpm static:test
pnpm static:build
pnpm static:deploy --dry-run
pnpm static:preview
```

修改 `plugins/` 下的本地插件源码后，一键重建产物（保留 `.d.ts` 声明文件）：

```bash
pnpm plugins:build
# 或只构建指定插件：node plugins/build.mjs search
```

## 本地手动发布

在 `.env.static` 中填入 `CLOUDFLARE_ACCOUNT_ID` 和具备 `Workers Scripts: Edit` 权限的 `CLOUDFLARE_API_TOKEN`（留空 `COUCHDB_URL` 时默认读取本地 `content/`）：

```bash
pnpm static:build
pnpm static:deploy --dry-run
pnpm static:deploy
```

## 自建服务器单容器部署（Docker Compose）

1. 复制并填写环境变量：

```bash
cp .env.static.example .env.static
```

2. 在 `.env.static` 中填写 Cloudflare 凭据与 CouchDB 连接信息：

```dotenv
CLOUDFLARE_ACCOUNT_ID=你的账号ID
CLOUDFLARE_API_TOKEN=具备 Workers Scripts Edit 权限的令牌

COUCHDB_URL=https://couchdb.example.com
COUCHDB_DATABASE=obsidian
COUCHDB_USERNAME=你的用户名
COUCHDB_PASSWORD=你的密码
COUCHDB_PASSPHRASE=你的 LiveSync E2EE 密码（未加密则留空）
COUCHDB_OBFUSCATE_PASSPHRASE=路径混淆独立密码（未单独设置则留空）
COUCHDB_BASE_DIR=blog/
```

发布器首次启动自动从 CouchDB 同步 `COUCHDB_BASE_DIR` 下的公开笔记并触发构建，后续通过 `_changes` 长轮询实时响应改动并持久化 `lastSeq` 断点续传，不再需要 `livesync-bridge` 容器或人工创建 `.publisher-ready`。

3. 构建并启动单容器服务：

```bash
docker compose -f deploy/compose.static.yaml build
docker compose -f deploy/compose.static.yaml up -d
docker compose -f deploy/compose.static.yaml logs -f publisher
```

升级代码后重建即可（不要使用 `down --volumes`，以免清空状态缓存）：

```bash
git pull
docker compose -f deploy/compose.static.yaml build publisher
docker compose -f deploy/compose.static.yaml up -d publisher
```

## 回滚线上版本

```bash
pnpm exec wrangler versions list --config apps/static/wrangler.jsonc
pnpm exec wrangler rollback <目标版本ID> --config apps/static/wrangler.jsonc
```

## 缓存与一致性机制

* **SQLite WAL + 自动 GC**：`parse.sqlite` 记录每条缓存的 `compiler_id` 与 `last_used_at`，每次构建提交后自动清理旧编译器版本和超过 7 天未命中的过期项；启用 OG 图时同步清理孤儿 `og-cache/` 目录。
* **增量直传 Cloudflare**：先提交全量 `{ path: { hash, size } }` 清单，仅上传平台返回的缺失文件（支持 bulk multipart 与 single-asset 双模式及 429/5xx 指数退避重试），全量命中时 0 文件上传直接绑定版本。
* **串行部署与原子快照**：部署期间的新改动合并为最新快照串行发布；`_headers` 强制 `Cache-Control: public, max-age=0, must-revalidate` 保证即时生效。
