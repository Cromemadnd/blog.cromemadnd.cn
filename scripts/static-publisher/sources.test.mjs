import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { createPBKDF2Salt, encrypt as encryptHkdf } from "octagonal-wheels/encryption/hkdf"
import { CouchDBLiveSyncSource } from "./sources/couchdb.mjs"
import { resolveSourceType } from "./sources/index.mjs"

test("resolveSourceType defaults to couchdb when COUCHDB_URL is set, otherwise fs", () => {
  assert.equal(resolveSourceType({}), "fs")
  assert.equal(resolveSourceType({ COUCHDB_URL: "https://couch.example.com" }), "couchdb")
  assert.equal(resolveSourceType({ STATIC_SOURCE_TYPE: "fs", COUCHDB_URL: "https://x" }), "fs")
  assert.throws(() => resolveSourceType({ STATIC_SOURCE_TYPE: "git" }))
})

test("CouchDBLiveSyncSource decrypts HKDF chunks, filters baseDir, handles eden & deletions, and resumes seq", async (t) => {
  const state = await fs.mkdtemp(path.join(os.tmpdir(), "couchdb-src-"))
  t.after(() => fs.rm(state, { recursive: true, force: true }))

  const passphrase = "test-vault-passphrase"
  const salt = createPBKDF2Salt()
  const saltBase64 = Buffer.from(salt).toString("base64")

  const encryptedPath = `/\\:${await encryptHkdf(
    JSON.stringify({
      path: "blog/hello.md",
      mtime: 1734112000000,
      ctime: 1734112000000,
      size: 28,
      children: ["h:c1", "h:c2"],
    }),
    passphrase,
    salt,
  )}`
  const encryptedPrivatePath = `/\\:${await encryptHkdf(
    JSON.stringify({
      path: "private/secret.md",
      mtime: 1734112000000,
      children: ["h:c1"],
    }),
    passphrase,
    salt,
  )}`
  const chunk1 = await encryptHkdf("# Hello\n", passphrase, salt)
  const chunk2 = await encryptHkdf("World from LiveSync!", passphrase, salt)
  const binChunk = await encryptHkdf(
    Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64"),
    passphrase,
    salt,
  )

  let phase = 0
  const fetchImpl = async (url, init) => {
    if (url.endsWith("/_local/obsidian_livesync_sync_parameters")) {
      return new Response(JSON.stringify({ pbkdf2salt: saltBase64 }), { status: 200 })
    }
    if (url.includes("/_all_docs?include_docs=true")) {
      const { keys } = JSON.parse(init.body)
      const store = {
        "h:c2": chunk2,
        "h:bin": binChunk,
      }
      return new Response(
        JSON.stringify({
          rows: keys.map((id) => ({ id, doc: store[id] ? { _id: id, data: store[id] } : null })),
        }),
        { status: 200 },
      )
    }
    if (url.includes("/_changes?")) {
      phase++
      if (phase === 1) {
        return new Response(
          JSON.stringify({
            last_seq: "seq-1",
            results: [
              {
                id: "f:doc-hello",
                doc: {
                  _id: "f:doc-hello",
                  path: encryptedPath,
                  type: "plain",
                  mtime: 1734112000000,
                  children: ["h:c1", "h:c2"],
                  eden: { "h:c1": { data: chunk1, epoch: 1 } },
                },
              },
              {
                id: "f:doc-private",
                doc: {
                  _id: "f:doc-private",
                  path: encryptedPrivatePath,
                  type: "plain",
                  data: chunk1,
                },
              },
              {
                id: "f:doc-img",
                doc: {
                  _id: "f:doc-img",
                  path: "blog/assets/pic.png",
                  type: "newnote",
                  children: ["h:bin"],
                },
              },
            ],
          }),
          { status: 200 },
        )
      }
      assert.match(url, /since=seq-1/)
      return new Response(
        JSON.stringify({
          last_seq: "seq-2",
          results: [{ id: "f:doc-hello", deleted: true }],
        }),
        { status: 200 },
      )
    }
    return new Response("not found", { status: 404 })
  }

  const source = new CouchDBLiveSyncSource({
    url: "https://couch.example.test",
    database: "obsidian",
    passphrase,
    baseDir: "blog/",
    stateDir: state,
    fetchImpl,
    log: () => {},
  })

  const mirror = await source.init()
  assert.equal(
    await fs.readFile(path.join(mirror, "hello.md"), "utf8"),
    "# Hello\nWorld from LiveSync!",
  )
  assert.deepEqual(
    await fs.readFile(path.join(mirror, "assets/pic.png")),
    Buffer.from([0x89, 0x50, 0x4e, 0x47]),
  )
  await assert.rejects(fs.access(path.join(mirror, "secret.md")))

  const delta = await source.pollOnce({ longpoll: false })
  assert.equal(delta.changed, true)
  assert.equal(delta.count, 1)
  await assert.rejects(fs.access(path.join(mirror, "hello.md")))
})
