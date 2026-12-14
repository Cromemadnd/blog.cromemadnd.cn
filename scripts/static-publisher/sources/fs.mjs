import fs from "node:fs/promises"
import path from "node:path"
import chokidar from "chokidar"

export class FilesystemSource {
  constructor({
    sourceDir,
    scanMs = 30000,
    readyFile = "",
    log = (obj) => console.log(JSON.stringify(obj)),
  }) {
    this.sourceDir = path.resolve(sourceDir)
    this.scanMs = scanMs
    this.readyFile = readyFile
    this.log = log
    this.watcher = null
    this.scanTimer = null
  }

  getSourceDir() {
    return this.sourceDir
  }

  async assertReady() {
    if (this.readyFile) await fs.access(this.readyFile)
  }

  async init() {
    return this.sourceDir
  }

  async watch(onChange) {
    this.watcher = chokidar.watch(this.sourceDir, {
      ignoreInitial: true,
      awaitWriteFinish: { stabilityThreshold: 250, pollInterval: 100 },
    })
    this.watcher.on("all", () => onChange())
    this.watcher.on("error", (error) =>
      this.log({ event: "watch-error", error: error.message }),
    )
    await new Promise((resolve) => this.watcher.once("ready", resolve))
    this.scanTimer = setInterval(() => onChange(100), this.scanMs)
    onChange(100)
  }

  async close() {
    clearInterval(this.scanTimer)
    this.scanTimer = null
    await this.watcher?.close()
    this.watcher = null
  }
}
