import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import {
  computeAssetHash,
  deployDirectToCloudflare,
  parseJsonc,
} from "./cloudflare.mjs"
import { finalizeOutput } from "./files.mjs"

function fakeJwt(payload) {
  const header = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url")
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url")
  return `${header}.${body}.sig`
}

async function createTempSnapshot(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "cf-direct-"))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const out = path.join(root, "out")
  await fs.mkdir(path.join(out, "static"), { recursive: true })
  await fs.writeFile(path.join(out, "index.html"), "<!doctype html><h1>hi</h1>")
  await fs.writeFile(path.join(out, "static/app.js"), "console.log(1)")
  const manifest = await finalizeOutput(out)
  const configPath = path.join(root, "wrangler.jsonc")
  await fs.writeFile(
    configPath,
    `{
      // comment
      "name": "test-blog",
      "compatibility_date": "2026-10-25",
      "assets": {
        "html_handling": "auto-trailing-slash",
        "not_found_handling": "404-page",
      },
    }`,
  )
  return { out, manifest, configPath }
}

test("parseJsonc strips comments and trailing commas", () => {
  const parsed = parseJsonc(`{
    // single line
    "name": "a//b", /* block */
    "arr": [1, 2,],
  }`)
  assert.deepEqual(parsed, { name: "a//b", arr: [1, 2] })
})

test("dry-run builds manifest without network calls or credentials", async (t) => {
  const { out, manifest, configPath } = await createTempSnapshot(t)
  let called = 0
  const result = await deployDirectToCloudflare({
    directory: out,
    inventoryFiles: manifest.files,
    configPath,
    dryRun: true,
    accountId: "",
    apiToken: "",
    fetchImpl: async () => {
      called++
      throw new Error("should not call fetch")
    },
  })
  assert.equal(called, 0)
  assert.equal(result.dryRun, true)
  assert.equal(result.scriptName, "test-blog")
  assert.equal(result.totalFiles, 2)
  assert.equal(result.hasHeaders, true)
})

test("bulk upload sends only requested missing hashes and deploys with _headers", async (t) => {
  const { out, manifest, configPath } = await createTempSnapshot(t)
  const indexHash = computeAssetHash(Buffer.from("<!doctype html><h1>hi</h1>"), "index.html")
  const requests = []
  const sessionJwt = fakeJwt({ wrangler_single_asset_uploads: false })
  const completionJwt = fakeJwt({ completion: true })

  const fetchImpl = async (url, init) => {
    requests.push({ url, method: init.method, headers: init.headers, body: init.body })
    if (url.endsWith("/assets-upload-session")) {
      const parsed = JSON.parse(init.body)
      assert.equal(parsed.manifest["/_headers"], undefined)
      assert.equal(parsed.manifest["/index.html"].hash, indexHash)
      return new Response(
        JSON.stringify({ success: true, result: { jwt: sessionJwt, buckets: [[indexHash]] } }),
        { status: 200 },
      )
    }
    if (url.includes("/workers/assets/upload?base64=true")) {
      assert.equal(init.headers.Authorization, `Bearer ${sessionJwt}`)
      assert.ok(init.body instanceof FormData)
      const file = init.body.get(indexHash)
      assert.ok(file)
      assert.equal(await file.text(), Buffer.from("<!doctype html><h1>hi</h1>").toString("base64"))
      return new Response(JSON.stringify({ success: true, result: { jwt: completionJwt } }), {
        status: 200,
      })
    }
    if (url.endsWith("/workers/scripts/test-blog")) {
      assert.equal(init.method, "PUT")
      const meta = JSON.parse(init.body.get("metadata"))
      assert.equal(meta.assets.jwt, completionJwt)
      assert.equal(meta.assets.config.not_found_handling, "404-page")
      assert.match(meta.assets.config._headers, /must-revalidate/)
      assert.equal(meta.compatibility_date, "2026-10-25")
      return new Response(JSON.stringify({ success: true, result: { id: "test-blog" } }), {
        status: 200,
      })
    }
    throw new Error(`Unexpected URL: ${url}`)
  }

  const stats = await deployDirectToCloudflare({
    directory: out,
    inventoryFiles: manifest.files,
    configPath,
    accountId: "acc-1",
    apiToken: "tok-1",
    fetchImpl,
    sleep: async () => {},
  })

  assert.equal(requests.length, 3)
  assert.equal(stats.totalFiles, 2)
  assert.equal(stats.uploadedFiles, 1)
  assert.equal(stats.skippedFiles, 1)
})

test("skips Phase 2 upload when Cloudflare already has all asset hashes", async (t) => {
  const { out, manifest, configPath } = await createTempSnapshot(t)
  const sessionJwt = fakeJwt({ completion: true })
  const urls = []

  const fetchImpl = async (url) => {
    urls.push(url)
    if (url.endsWith("/assets-upload-session")) {
      return new Response(
        JSON.stringify({ success: true, result: { jwt: sessionJwt, buckets: [] } }),
        { status: 200 },
      )
    }
    if (url.endsWith("/workers/scripts/test-blog")) {
      return new Response(JSON.stringify({ success: true, result: { id: "test-blog" } }), {
        status: 200,
      })
    }
    throw new Error(`Unexpected URL: ${url}`)
  }

  const stats = await deployDirectToCloudflare({
    directory: out,
    inventoryFiles: manifest.files,
    configPath,
    accountId: "acc-1",
    apiToken: "tok-1",
    fetchImpl,
  })

  assert.equal(urls.length, 2)
  assert.equal(stats.uploadedFiles, 0)
  assert.equal(stats.skippedFiles, 2)
})

test("single-asset mode retries transient 503 and completes upload", async (t) => {
  const { out, manifest, configPath } = await createTempSnapshot(t)
  const indexHash = computeAssetHash(Buffer.from("<!doctype html><h1>hi</h1>"), "index.html")
  const sessionJwt = fakeJwt({ wrangler_single_asset_uploads: true })
  const completionJwt = fakeJwt({ completion: true })
  let uploadCalls = 0

  const fetchImpl = async (url) => {
    if (url.endsWith("/assets-upload-session")) {
      return new Response(
        JSON.stringify({ success: true, result: { jwt: sessionJwt, buckets: [[indexHash]] } }),
        { status: 200 },
      )
    }
    if (url.endsWith(`/workers/assets/upload/${indexHash}`)) {
      uploadCalls++
      if (uploadCalls === 1) {
        return new Response("temporary unavailable", { status: 503 })
      }
      return new Response(JSON.stringify({ success: true, result: { jwt: completionJwt } }), {
        status: 200,
      })
    }
    if (url.endsWith("/workers/scripts/test-blog")) {
      return new Response(JSON.stringify({ success: true, result: { id: "test-blog" } }), {
        status: 200,
      })
    }
    throw new Error(`Unexpected URL: ${url}`)
  }

  const stats = await deployDirectToCloudflare({
    directory: out,
    inventoryFiles: manifest.files,
    configPath,
    accountId: "acc-1",
    apiToken: "tok-1",
    fetchImpl,
    sleep: async () => {},
  })

  assert.equal(uploadCalls, 2)
  assert.equal(stats.uploadedFiles, 1)
})
