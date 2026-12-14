import fs from "node:fs/promises"
import path from "node:path"
import { createHash } from "node:crypto"
import { mapFiles } from "./files.mjs"

const CF_API_BASE = "https://api.cloudflare.com/client/v4"
const MAX_UPLOAD_ATTEMPTS = 4
const BULK_CONCURRENCY = 3
const SINGLE_CONCURRENCY = 16
const RESERVED_HOST_FILES = new Set(["_headers", "_redirects", ".assetsignore"])

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".cjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".rss": "application/rss+xml; charset=utf-8",
  ".atom": "application/atom+xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".eot": "application/vnd.ms-fontobject",
  ".pdf": "application/pdf",
  ".wasm": "application/wasm",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".ogg": "audio/ogg",
  ".zip": "application/zip",
  ".webmanifest": "application/manifest+json; charset=utf-8",
}

export function getContentType(filepath) {
  const ext = path.extname(filepath).toLowerCase()
  return MIME_TYPES[ext] ?? "application/octet-stream"
}

export function parseJsonc(text) {
  let out = ""
  let inString = false
  let escaped = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    const next = text[i + 1]
    if (inString) {
      out += ch
      if (escaped) escaped = false
      else if (ch === "\\") escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      out += ch
      continue
    }
    if (ch === "/" && next === "/") {
      i += 1
      while (i + 1 < text.length && text[i + 1] !== "\n") i++
      continue
    }
    if (ch === "/" && next === "*") {
      i += 2
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++
      i += 1
      continue
    }
    out += ch
  }
  const withoutTrailingCommas = out.replace(/,\s*([}\]])/g, "$1")
  return JSON.parse(withoutTrailingCommas)
}

export async function loadWorkerConfig(configPath) {
  const raw = await fs.readFile(configPath, "utf8")
  const parsed = parseJsonc(raw)
  const name = process.env.CLOUDFLARE_WORKER_NAME || parsed.name
  if (!name) throw new Error(`Missing worker name in ${configPath}`)
  return {
    name,
    compatibility_date: parsed.compatibility_date,
    compatibility_flags: parsed.compatibility_flags,
    assets: parsed.assets ?? {},
  }
}

export function computeAssetHash(bytes, relativePath) {
  const base64Contents = bytes.toString("base64")
  const ext = path.extname(relativePath).slice(1)
  return createHash("sha256")
    .update(base64Contents + ext)
    .digest("hex")
    .slice(0, 32)
}

export function decodeJwtPayload(token) {
  try {
    const parts = token.split(".")
    if (parts.length < 2) return {}
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"))
  } catch {
    return {}
  }
}

async function readOptionalFile(filepath) {
  try {
    return await fs.readFile(filepath, "utf8")
  } catch (error) {
    if (error.code === "ENOENT") return undefined
    throw error
  }
}

export async function buildUploadManifest(directory, inventoryFiles) {
  const relativePaths = Object.keys(inventoryFiles).sort()
  const manifest = {}
  const hashToFile = new Map()
  const entries = await mapFiles(relativePaths, async (relative) => {
    if (RESERVED_HOST_FILES.has(relative)) return null
    const absPath = path.join(directory, relative)
    const bytes = await fs.readFile(absPath)
    const fileHash = computeAssetHash(bytes, relative)
    const assetPath = `/${relative.split(path.sep).join("/")}`
    return { assetPath, absPath, relative, hash: fileHash, size: bytes.length }
  })
  for (const item of entries) {
    if (!item) continue
    manifest[item.assetPath] = { hash: item.hash, size: item.size }
    if (!hashToFile.has(item.hash)) {
      hashToFile.set(item.hash, item)
    }
  }
  const _headers = await readOptionalFile(path.join(directory, "_headers"))
  const _redirects = await readOptionalFile(path.join(directory, "_redirects"))
  return { manifest, hashToFile, _headers, _redirects }
}

async function parseCloudflareResponse(response, context) {
  const text = await response.text()
  let json = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = null
  }
  if (!response.ok || (json && json.success === false)) {
    const details =
      json?.errors?.map((e) => `${e.code ?? ""}:${e.message ?? ""}`).join("; ") ||
      text.slice(0, 300)
    const retryAfter = response.headers.get("retry-after")
    const err = new Error(
      `Cloudflare API ${context} failed (${response.status}): ${details || response.statusText}`,
    )
    err.status = response.status
    err.retryable = response.status === 429 || response.status >= 500
    if (retryAfter) {
      const secs = Number(retryAfter)
      if (Number.isFinite(secs) && secs >= 0) err.retryAfterMs = secs * 1000
    }
    throw err
  }
  return json?.result
}

async function withRetries(action, sleep = (ms) => new Promise((r) => setTimeout(r, ms))) {
  let attempt = 0
  while (true) {
    try {
      return await action()
    } catch (error) {
      attempt++
      if (!error.retryable || attempt >= MAX_UPLOAD_ATTEMPTS) throw error
      const delayMs = error.retryAfterMs ?? Math.min(1000 * 2 ** (attempt - 1), 8000)
      await sleep(delayMs)
    }
  }
}

async function runPool(items, concurrency, worker) {
  let next = 0
  const results = new Array(items.length)
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const index = next++
      if (index >= items.length) return
      results[index] = await worker(items[index], index)
    }
  })
  await Promise.all(workers)
  return results
}

export async function deployDirectToCloudflare({
  directory,
  inventoryFiles,
  configPath,
  dryRun = false,
  accountId = process.env.CLOUDFLARE_ACCOUNT_ID,
  apiToken = process.env.CLOUDFLARE_API_TOKEN,
  apiBase = process.env.CLOUDFLARE_API_BASE || CF_API_BASE,
  fetchImpl = globalThis.fetch,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
  const workerConfig = await loadWorkerConfig(configPath)
  const { manifest, hashToFile, _headers, _redirects } = await buildUploadManifest(
    directory,
    inventoryFiles,
  )
  const totalFiles = Object.keys(manifest).length
  const totalBytes = Object.values(manifest).reduce((sum, entry) => sum + entry.size, 0)

  if (dryRun) {
    return {
      dryRun: true,
      scriptName: workerConfig.name,
      totalFiles,
      totalBytes,
      uploadedFiles: 0,
      uploadedBytes: 0,
      skippedFiles: totalFiles,
      hasHeaders: Boolean(_headers),
      hasRedirects: Boolean(_redirects),
    }
  }

  if (!accountId || !apiToken) {
    throw new Error(
      "Missing CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN for direct Cloudflare upload",
    )
  }

  const base = apiBase.replace(/\/+$/, "")
  const authHeaders = { Authorization: `Bearer ${apiToken}` }
  const uploadStart = Date.now()

  // Phase 1: Register asset manifest and obtain upload session JWT + missing hash buckets.
  const session = await withRetries(async () => {
    const res = await fetchImpl(
      `${base}/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerConfig.name)}/assets-upload-session`,
      {
        method: "POST",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ manifest }),
      },
    )
    return parseCloudflareResponse(res, "assets-upload-session")
  }, sleep)

  if (!session?.jwt) {
    throw new Error("Cloudflare assets-upload-session returned no session JWT")
  }

  const buckets = Array.isArray(session.buckets) ? session.buckets : []
  const hashesToUpload = buckets.flat()
  let completionJwt = hashesToUpload.length === 0 ? session.jwt : ""
  let uploadedFiles = 0
  let uploadedBytes = 0

  // Phase 2: Upload only the missing/modified assets requested by Cloudflare.
  if (hashesToUpload.length > 0) {
    const payload = decodeJwtPayload(session.jwt)
    const singleMode = payload.wrangler_single_asset_uploads === true
    const concurrency = singleMode
      ? Math.max(1, Math.floor(Number(payload.edge_kv_upload_concurrency) || SINGLE_CONCURRENCY))
      : BULK_CONCURRENCY

    if (singleMode) {
      await runPool(hashesToUpload, concurrency, async (fileHash) => {
        const entry = hashToFile.get(fileHash)
        if (!entry) throw new Error(`Cloudflare requested unknown asset hash: ${fileHash}`)
        const bytes = await fs.readFile(entry.absPath)
        const result = await withRetries(async () => {
          const res = await fetchImpl(
            `${base}/accounts/${encodeURIComponent(accountId)}/workers/assets/upload/${encodeURIComponent(fileHash)}`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${session.jwt}`,
                "Content-Type": getContentType(entry.absPath),
              },
              body: bytes,
            },
          )
          return parseCloudflareResponse(res, `assets/upload/${fileHash}`)
        }, sleep)
        uploadedFiles += 1
        uploadedBytes += bytes.length
        if (result?.jwt) completionJwt = result.jwt
      })
    } else {
      await runPool(buckets, concurrency, async (bucket) => {
        const result = await withRetries(async () => {
          const form = new FormData()
          for (const fileHash of bucket) {
            const entry = hashToFile.get(fileHash)
            if (!entry) throw new Error(`Cloudflare requested unknown asset hash: ${fileHash}`)
            const bytes = await fs.readFile(entry.absPath)
            form.append(
              fileHash,
              new File([bytes.toString("base64")], fileHash, {
                type: getContentType(entry.absPath),
              }),
              fileHash,
            )
          }
          const res = await fetchImpl(
            `${base}/accounts/${encodeURIComponent(accountId)}/workers/assets/upload?base64=true`,
            {
              method: "POST",
              headers: { Authorization: `Bearer ${session.jwt}` },
              body: form,
            },
          )
          return parseCloudflareResponse(res, "assets/upload")
        }, sleep)
        for (const fileHash of bucket) {
          const entry = hashToFile.get(fileHash)
          if (entry) {
            uploadedFiles += 1
            uploadedBytes += entry.size
          }
        }
        if (result?.jwt) completionJwt = result.jwt
      })
    }

    if (!completionJwt) {
      throw new Error("Cloudflare asset upload completed without returning a completion JWT")
    }
  }
  const uploadMs = Date.now() - uploadStart

  // Phase 3: Atomically attach the completion token + static asset config to the Worker.
  const deployStart = Date.now()
  const assetConfig = {}
  if (workerConfig.assets.html_handling !== undefined) {
    assetConfig.html_handling = workerConfig.assets.html_handling
  }
  if (workerConfig.assets.not_found_handling !== undefined) {
    assetConfig.not_found_handling = workerConfig.assets.not_found_handling
  }
  if (workerConfig.assets.base_path !== undefined) {
    assetConfig.base_path = workerConfig.assets.base_path
  }
  if (_headers !== undefined) assetConfig._headers = _headers
  if (_redirects !== undefined) assetConfig._redirects = _redirects

  const metadata = {
    assets: {
      jwt: completionJwt,
      config: assetConfig,
    },
    ...(workerConfig.compatibility_date
      ? { compatibility_date: workerConfig.compatibility_date }
      : {}),
    ...(workerConfig.compatibility_flags
      ? { compatibility_flags: workerConfig.compatibility_flags }
      : {}),
  }

  await withRetries(async () => {
    const form = new FormData()
    form.set("metadata", JSON.stringify(metadata))
    const res = await fetchImpl(
      `${base}/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerConfig.name)}`,
      {
        method: "PUT",
        headers: authHeaders,
        body: form,
      },
    )
    return parseCloudflareResponse(res, "workers/scripts PUT")
  }, sleep)

  return {
    dryRun: false,
    scriptName: workerConfig.name,
    totalFiles,
    totalBytes,
    uploadedFiles,
    uploadedBytes,
    skippedFiles: totalFiles - uploadedFiles,
    uploadMs,
    deployMs: Date.now() - deployStart,
  }
}
