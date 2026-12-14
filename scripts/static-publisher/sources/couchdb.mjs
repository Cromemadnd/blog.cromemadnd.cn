import fs from "node:fs/promises"
import path from "node:path"
import { decrypt as decryptLegacy, ENCRYPT_V2_PREFIX, ENCRYPT_V3_PREFIX } from "octagonal-wheels/encryption"
import {
  decrypt as decryptHkdf,
  decryptWithEphemeralSalt,
  HKDF_ENCRYPTED_PREFIX,
  HKDF_SALTED_ENCRYPTED_PREFIX,
} from "octagonal-wheels/encryption/hkdf"
import { readJson, writeJson } from "../files.mjs"

const DEFAULT_TIMEOUT_MS = 30000
const DEFAULT_RECONNECT_MS = 3000

function normalizeBaseDir(baseDir) {
  if (!baseDir) return ""
  const clean = baseDir.replace(/^\/+/, "").replace(/\\/g, "/")
  return clean.endsWith("/") ? clean : `${clean}/`
}

function decodeSalt(raw) {
  if (!raw) return null
  if (raw instanceof Uint8Array) return raw
  if (Array.isArray(raw)) return new Uint8Array(raw)
  if (typeof raw === "string") {
    return new Uint8Array(Buffer.from(raw, "base64"))
  }
  return null
}

export function isEncryptedString(value) {
  if (typeof value !== "string" || value.length < 2) return false
  return (
    value.startsWith(HKDF_ENCRYPTED_PREFIX) ||
    value.startsWith(HKDF_SALTED_ENCRYPTED_PREFIX) ||
    value.startsWith(ENCRYPT_V3_PREFIX) ||
    value.startsWith(ENCRYPT_V2_PREFIX) ||
    value.startsWith('["')
  )
}

export async function decryptLiveSyncText(value, passphrase, pbkdf2Salt) {
  if (typeof value !== "string" || !passphrase || !isEncryptedString(value)) {
    return value
  }
  if (value.startsWith(HKDF_SALTED_ENCRYPTED_PREFIX)) {
    return decryptWithEphemeralSalt(value, passphrase)
  }
  if (value.startsWith(HKDF_ENCRYPTED_PREFIX)) {
    if (!pbkdf2Salt) {
      throw new Error("HKDF encrypted LiveSync payload requires pbkdf2salt from CouchDB")
    }
    return decryptHkdf(value, passphrase, pbkdf2Salt)
  }
  try {
    return await decryptLegacy(value, passphrase, false)
  } catch {
    return decryptLegacy(value, passphrase, true)
  }
}

export async function resolveLiveSyncDoc(doc, { passphrase, obfuscatePassphrase, pbkdf2Salt }) {
  const pathPassphrase = obfuscatePassphrase || passphrase
  let rawPath = typeof doc.path === "string" && doc.path.length > 0 ? doc.path : doc._id
  if (typeof rawPath !== "string") return null

  // LiveSync marks encrypted metadata paths with "/\:" (e.g. "/\:%=..." for HKDF
  // where the decrypted payload is a JSON object { path, mtime, ctime, size, children }),
  // or legacy "f:" prefixes on IDs.
  if (rawPath.startsWith("/\\:")) {
    rawPath = rawPath.slice(3)
  } else if (rawPath.startsWith("f:")) {
    rawPath = rawPath.slice(2)
  }

  let decrypted = rawPath
  if (pathPassphrase && isEncryptedString(rawPath)) {
    decrypted = await decryptLiveSyncText(rawPath, pathPassphrase, pbkdf2Salt)
  }

  if (decrypted.startsWith("{")) {
    try {
      const meta = JSON.parse(decrypted)
      if (meta && typeof meta.path === "string") {
        return {
          ...doc,
          ...meta,
          path: meta.path.replace(/^\/+/, "").replace(/\\/g, "/"),
        }
      }
    } catch {
      // Fall through and treat as plain path string.
    }
  }

  return {
    ...doc,
    path: decrypted.replace(/^\/+/, "").replace(/\\/g, "/"),
  }
}

export async function resolveLiveSyncDocPath(doc, opts) {
  const resolved = await resolveLiveSyncDoc(doc, opts)
  return resolved?.path ?? null
}

function isInternalDocId(id) {
  return (
    !id ||
    id.startsWith("_") ||
    id.startsWith("h:") ||
    id.startsWith("ix:") ||
    id.startsWith("ps:") ||
    id.startsWith("i:") ||
    id.startsWith("cc:") ||
    id === "obsydian_livesync_version"
  )
}

function assertSafeRelativePath(relative) {
  const normalized = path.posix.normalize(relative)
  if (
    !normalized ||
    normalized === "." ||
    normalized.startsWith("..") ||
    path.posix.isAbsolute(normalized)
  ) {
    throw new Error(`Unsafe vault path: ${relative}`)
  }
  return normalized
}

export class CouchDBLiveSyncSource {
  constructor({
    url,
    database,
    username = "",
    password = "",
    passphrase = "",
    obfuscatePassphrase = "",
    pbkdf2Salt = null,
    baseDir = "",
    stateDir,
    mirrorDir,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    reconnectMs = DEFAULT_RECONNECT_MS,
    fetchImpl = globalThis.fetch,
    log = (obj) => console.log(JSON.stringify(obj)),
  }) {
    if (!url || !database) {
      throw new Error("CouchDB source requires url and database")
    }
    this.dbUrl = `${url.replace(/\/+$/, "")}/${encodeURIComponent(database)}`
    this.authHeader =
      username || password
        ? `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`
        : null
    this.passphrase = passphrase
    this.obfuscatePassphrase = obfuscatePassphrase
    this.pbkdf2Salt = decodeSalt(pbkdf2Salt)
    this.baseDir = normalizeBaseDir(baseDir)
    this.stateDir = stateDir
    this.mirrorDir = mirrorDir ?? path.join(stateDir, "mirror")
    this.stateFile = path.join(stateDir, "couchdb-sync.json")
    this.timeoutMs = timeoutMs
    this.reconnectMs = reconnectMs
    this.fetchImpl = fetchImpl
    this.log = log
    this.closed = false
    this.abortController = null
    this.loopPromise = null
    this.docPaths = {}
    this.lastSeq = "0"
    this.ready = false
  }

  headers(extra = {}) {
    return {
      ...(this.authHeader ? { Authorization: this.authHeader } : {}),
      ...extra,
    }
  }

  async fetchJson(relativeUrl, init = {}) {
    const res = await this.fetchImpl(`${this.dbUrl}${relativeUrl}`, {
      ...init,
      headers: this.headers(init.headers),
    })
    if (res.status === 404) return null
    if (!res.ok) {
      const body = await res.text().catch(() => "")
      throw new Error(`CouchDB ${relativeUrl} failed (${res.status}): ${body.slice(0, 200)}`)
    }
    return res.json()
  }

  async ensurePbkdf2Salt() {
    if (this.pbkdf2Salt || (!this.passphrase && !this.obfuscatePassphrase)) return
    const candidates = [
      "/_local/obsidian_livesync_sync_parameters",
      "/obsydian_livesync_version",
    ]
    for (const docUrl of candidates) {
      const doc = await this.fetchJson(docUrl)
      const salt = decodeSalt(doc?.pbkdf2salt)
      if (salt && salt.length > 0) {
        this.pbkdf2Salt = salt
        return
      }
    }
  }

  async fetchChunks(chunkIds) {
    if (chunkIds.length === 0) return new Map()
    const res = await this.fetchJson("/_all_docs?include_docs=true", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keys: chunkIds }),
    })
    const map = new Map()
    for (const row of res?.rows ?? []) {
      if (row.doc && typeof row.doc.data === "string") {
        map.set(row.id, row.doc.data)
      }
    }
    return map
  }

  async reconstructContent(doc) {
    const parts = []
    if (Array.isArray(doc.children) && doc.children.length > 0) {
      const eden = doc.eden && typeof doc.eden === "object" ? doc.eden : {}
      const missingIds = doc.children.filter((id) => !(id in eden))
      const fetched = await this.fetchChunks([...new Set(missingIds)])
      for (const chunkId of doc.children) {
        let rawChunk =
          eden[chunkId] && typeof eden[chunkId].data === "string"
            ? eden[chunkId].data
            : fetched.get(chunkId)
        if (rawChunk === undefined) {
          throw new Error(`Missing LiveSync chunk ${chunkId} for doc ${doc._id}`)
        }
        rawChunk = await decryptLiveSyncText(rawChunk, this.passphrase, this.pbkdf2Salt)
        parts.push(rawChunk)
      }
    } else if (typeof doc.data === "string") {
      parts.push(await decryptLiveSyncText(doc.data, this.passphrase, this.pbkdf2Salt))
    } else if (Array.isArray(doc.data)) {
      for (const entry of doc.data) {
        if (typeof entry === "string") {
          parts.push(await decryptLiveSyncText(entry, this.passphrase, this.pbkdf2Salt))
        }
      }
    }
    const joined = parts.join("")
    if (doc.type === "newnote") {
      return Buffer.from(joined, "base64")
    }
    return Buffer.from(joined, "utf8")
  }

  async removeMirroredFile(relativePath) {
    const absPath = path.join(this.mirrorDir, relativePath)
    await fs.rm(absPath, { force: true })
    // Prune empty parent folders inside mirrorDir.
    let dir = path.dirname(absPath)
    while (dir.startsWith(this.mirrorDir) && dir !== this.mirrorDir) {
      const entries = await fs.readdir(dir).catch(() => [])
      if (entries.length > 0) break
      await fs.rmdir(dir).catch(() => {})
      dir = path.dirname(dir)
    }
  }

  async applyChange(change) {
    const docId = change.id
    if (isInternalDocId(docId)) return false
    const doc = change.doc
    const isDeleted = Boolean(change.deleted || doc?._deleted || doc?.deleted)

    if (isDeleted) {
      const prevRelative = this.docPaths[docId]
      if (!prevRelative) return false
      await this.removeMirroredFile(prevRelative)
      delete this.docPaths[docId]
      return true
    }

    if (!doc) return false
    if (doc.type && doc.type !== "plain" && doc.type !== "newnote") return false

    const resolvedDoc = await resolveLiveSyncDoc(doc, {
      passphrase: this.passphrase,
      obfuscatePassphrase: this.obfuscatePassphrase,
      pbkdf2Salt: this.pbkdf2Salt,
    })
    const fullPath = resolvedDoc?.path
    if (!fullPath) return false
    if (this.baseDir && !fullPath.startsWith(this.baseDir)) {
      const prevRelative = this.docPaths[docId]
      if (prevRelative) {
        await this.removeMirroredFile(prevRelative)
        delete this.docPaths[docId]
        return true
      }
      return false
    }

    const relative = assertSafeRelativePath(
      this.baseDir ? fullPath.slice(this.baseDir.length) : fullPath,
    )
    const prevRelative = this.docPaths[docId]
    if (prevRelative && prevRelative !== relative) {
      await this.removeMirroredFile(prevRelative)
    }

    const content = await this.reconstructContent(resolvedDoc)
    const target = path.join(this.mirrorDir, relative)
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, content)
    const mtimeMs = Number(resolvedDoc.mtime || Date.now())
    if (Number.isFinite(mtimeMs) && mtimeMs > 0) {
      await fs.utimes(target, mtimeMs / 1000, mtimeMs / 1000).catch(() => {})
    }
    this.docPaths[docId] = relative
    return true
  }

  async saveState() {
    await writeJson(this.stateFile, {
      lastSeq: this.lastSeq,
      baseDir: this.baseDir,
      docPaths: this.docPaths,
    })
  }

  async pollOnce({ longpoll = false, signal } = {}) {
    await this.ensurePbkdf2Salt()
    const params = new URLSearchParams({
      include_docs: "true",
      since: String(this.lastSeq),
    })
    if (longpoll) {
      params.set("feed", "longpoll")
      params.set("timeout", String(this.timeoutMs))
    }
    const payload = await this.fetchJson(`/_changes?${params.toString()}`, { signal })
    if (!payload) return { changed: false, count: 0 }
    let changed = false
    let count = 0
    for (const entry of payload.results ?? []) {
      const applied = await this.applyChange(entry)
      if (applied) {
        changed = true
        count++
      }
    }
    if (payload.last_seq !== undefined) {
      this.lastSeq = String(payload.last_seq)
    }
    await this.saveState()
    return { changed, count }
  }

  async init() {
    await fs.mkdir(this.mirrorDir, { recursive: true })
    const saved = await readJson(this.stateFile, null)
    if (saved && saved.baseDir === this.baseDir) {
      this.lastSeq = String(saved.lastSeq ?? "0")
      this.docPaths = saved.docPaths ?? {}
    } else {
      // BaseDir changed or clean start: reset mirror directory for exact consistency.
      await fs.rm(this.mirrorDir, { recursive: true, force: true })
      await fs.mkdir(this.mirrorDir, { recursive: true })
      this.lastSeq = "0"
      this.docPaths = {}
    }
    const initial = await this.pollOnce({ longpoll: false })
    this.ready = true
    this.log({
      event: "source-synced",
      type: "couchdb",
      lastSeq: this.lastSeq,
      files: Object.keys(this.docPaths).length,
      applied: initial.count,
    })
    return this.mirrorDir
  }

  async watch(onChange) {
    await this.init()
    onChange()
    this.loopPromise = (async () => {
      while (!this.closed) {
        this.abortController = new AbortController()
        try {
          const { changed, count } = await this.pollOnce({
            longpoll: true,
            signal: this.abortController.signal,
          })
          if (changed) {
            this.log({
              event: "source-changed",
              type: "couchdb",
              lastSeq: this.lastSeq,
              applied: count,
            })
            onChange()
          }
        } catch (error) {
          if (this.closed || error.name === "AbortError") break
          this.log({
            event: "source-error",
            type: "couchdb",
            error: error.message,
            retryMs: this.reconnectMs,
          })
          await new Promise((r) => setTimeout(r, this.reconnectMs))
        }
      }
    })()
  }

  async close() {
    this.closed = true
    this.abortController?.abort()
    await this.loopPromise
  }

  getSourceDir() {
    return this.mirrorDir
  }
}
