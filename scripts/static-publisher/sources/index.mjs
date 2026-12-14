import { CouchDBLiveSyncSource } from "./couchdb.mjs"
import { FilesystemSource } from "./fs.mjs"

export function resolveSourceType(env = process.env) {
  const explicit = env.STATIC_SOURCE_TYPE?.trim().toLowerCase()
  if (explicit) {
    if (!["fs", "couchdb"].includes(explicit)) {
      throw new Error(`Unsupported STATIC_SOURCE_TYPE: ${explicit} (expected fs | couchdb)`)
    }
    return explicit
  }
  if (env.COUCHDB_URL) return "couchdb"
  return "fs"
}

export function createSource({ state, scanMs, env = process.env, log }) {
  const type = resolveSourceType(env)
  if (type === "couchdb") {
    return {
      type,
      adapter: new CouchDBLiveSyncSource({
        url: env.COUCHDB_URL,
        database: env.COUCHDB_DATABASE,
        username: env.COUCHDB_USERNAME ?? "",
        password: env.COUCHDB_PASSWORD ?? "",
        passphrase: env.COUCHDB_PASSPHRASE ?? "",
        obfuscatePassphrase: env.COUCHDB_OBFUSCATE_PASSPHRASE ?? "",
        pbkdf2Salt: env.COUCHDB_PBKDF2_SALT ?? null,
        baseDir: env.COUCHDB_BASE_DIR ?? "",
        stateDir: state,
        log,
      }),
    }
  }
  return {
    type: "fs",
    adapter: new FilesystemSource({
      sourceDir: env.STATIC_SOURCE ?? "content",
      scanMs,
      readyFile: env.STATIC_READY_FILE ?? "",
      log,
    }),
  }
}
