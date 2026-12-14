// Client-side controller for DefaultFrame: desktop sidebar persistence,
// mobile tabbed views, explorer item depth indexing, and graph re-measure.
;(() => {
  const win = window as Window & { __quartzSidebarFrameInit?: boolean }
  if (win.__quartzSidebarFrameInit) return
  win.__quartzSidebarFrameInit = true

  type Side = "left" | "right"
  type SavedSidebarState = Partial<Record<Side, "open" | "collapsed">>

  const sides: readonly Side[] = ["left", "right"]
  const mobileQuery = window.matchMedia("(max-width: 1199.98px)")
  const desktopQuery = window.matchMedia("(min-width: 1200px)")
  const STORAGE_KEY = "sidebar-visibility"

  const root = () => document.getElementById("quartz-root")

  const readSavedState = (): SavedSidebarState => {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}")
      return parsed && typeof parsed === "object" ? parsed : {}
    } catch {
      return {}
    }
  }

  const syncSidebarToggle = (button: HTMLElement, collapsed: boolean) => {
    const label = (collapsed ? button.dataset.showLabel : button.dataset.hideLabel) ?? ""
    button.setAttribute("aria-pressed", collapsed ? "true" : "false")
    button.setAttribute("aria-label", label)
    button.setAttribute("title", label)
  }

  const syncAllSidebarToggles = () => {
    const el = root()
    if (!el) return

    for (const side of sides) {
      const collapsed = el.classList.contains(`${side}-sidebar-collapsed`)
      document
        .querySelectorAll<HTMLElement>(`.sidebar-toggle[data-sidebar="${side}"]`)
        .forEach((button) => syncSidebarToggle(button, collapsed))
    }
  }

  // PC-only persistence: re-apply the remembered collapsed state on load and
  // after every SPA nav (micromorph re-syncs the root's class attribute from
  // the fresh markup, which would otherwise reset the sidebars).
  const applySavedSidebarState = () => {
    const el = root()
    if (!el || !desktopQuery.matches) return
    const saved = readSavedState()
    for (const side of sides) {
      el.classList.toggle(`${side}-sidebar-collapsed`, saved[side] === "collapsed")
    }
    syncAllSidebarToggles()
  }

  const persistSidebarState = (side: Side, collapsed: boolean) => {
    const saved = readSavedState()
    saved[side] = collapsed ? "collapsed" : "open"
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved))
    } catch {
      // ignore storage errors in private mode
    }
  }

  const handleToggleClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement | null
    const button = target?.closest<HTMLElement>(".sidebar-toggle")
    if (!button) return

    const el = root()
    const side: Side = button.dataset.sidebar === "right" ? "right" : "left"
    const collapsedClass = `${side}-sidebar-collapsed`
    const collapsed = !el?.classList.contains(collapsedClass)
    el?.classList.toggle(collapsedClass, collapsed)
    persistSidebarState(side, collapsed)
    syncAllSidebarToggles()
  }

  document.addEventListener("click", handleToggleClick)
  document.addEventListener("DOMContentLoaded", syncAllSidebarToggles)
  applySavedSidebarState()

  // Mobile bottom bar switches between sub-pages (content is the default).
  // Each sub-page remembers its scroll offset, so leaving a tab and coming
  // back keeps the reader's place.
  const scrollMemory = new Map<string, number>()

  // The search button lives in the header on desktop, and is surfaced at the
  // top of the explorer tab on mobile. Because the search modal itself is a
  // native top-layer <dialog>, moving the widget never breaks overlay stacking.
  const findSearchWidget = () =>
    document.querySelector(".page-header .search") ??
    document.querySelector(".sidebar.left > .search")

  const placeSearchWidget = (nav: string) => {
    const search = findSearchWidget()
    if (!search) return
    if (nav === "left") {
      document.querySelector(".sidebar.left")?.prepend(search)
    } else if (search.closest(".sidebar")) {
      const host = document.querySelector(".toolbar-actions .flex-component")
      ;(host ?? document.querySelector(".toolbar-actions"))?.appendChild(search)
    }
  }

  const triggerGraphRebuild = () => {
    if (!document.querySelector(".graph-container")) return
    document.dispatchEvent(
      new CustomEvent("nav", {
        detail: { url: document.body.dataset.slug || "index", synthetic: true },
      }),
    )
  }

  const setMobileView = (nav: string) => {
    const el = root()
    if (!el) return
    const prev = el.dataset.mobileView || "content"
    if (nav !== prev) {
      scrollMemory.set(prev, window.scrollY)
      el.dataset.mobileView = nav
      // the target region only exists in layout once the attribute flipped;
      // wait a frame so its stored offset is reachable
      requestAnimationFrame(() => {
        window.scrollTo({ top: scrollMemory.get(nav) ?? 0, behavior: "instant" })
      })
    }

    placeSearchWidget(nav)
  }

  document.addEventListener("click", (event) => {
    const target = event.target as HTMLElement | null
    const button = target?.closest<HTMLElement>(".mobile-nav button[data-nav]")
    if (!button || !mobileQuery.matches || !button.dataset.nav) return
    setMobileView(button.dataset.nav)
  })

  // On mobile the TOC lives in its own sub-page with the article hidden, so a
  // heading anchor has nothing to scroll: capture the click before the SPA
  // router, switch to the content sub-page, then glide to the section.
  document.addEventListener(
    "click",
    (event) => {
      if (!mobileQuery.matches) return
      const targetEl = event.target as HTMLElement | null
      const link = targetEl?.closest<HTMLAnchorElement>('.toc-content a[href^="#"]')
      if (!link) return
      const href = link.getAttribute("href")
      if (!href) return
      const id = decodeURIComponent(href.slice(1))
      const target = document.getElementById(id)
      if (!target) return
      event.preventDefault()
      event.stopPropagation()
      setMobileView("content")
      requestAnimationFrame(() => {
        target.scrollIntoView({ behavior: "smooth", block: "start" })
      })
    },
    true,
  )

  // Observe graph containers so hidden-to-visible transitions (mobile right tab
  // switch or resizing from mobile to desktop) trigger a single synthetic build
  // without relying on click-time timing assumptions.
  let graphResizeObserver: ResizeObserver | null = null
  let observedGraph: HTMLElement | null = null
  let graphHadSize = false

  const observeGraphContainer = () => {
    const graphEl = document.querySelector<HTMLElement>(".graph-container")
    if (!graphEl) {
      graphResizeObserver?.disconnect()
      graphResizeObserver = null
      observedGraph = null
      graphHadSize = false
      return
    }
    if (observedGraph === graphEl && graphResizeObserver) return
    graphResizeObserver?.disconnect()
    observedGraph = graphEl
    graphHadSize = graphEl.clientWidth > 0 && graphEl.clientHeight > 0
    if (typeof ResizeObserver === "undefined") return
    graphResizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const hasSize = entry.contentRect.width > 0 && entry.contentRect.height > 0
        if (hasSize && !graphHadSize) {
          graphHadSize = true
          triggerGraphRebuild()
        } else if (!hasSize) {
          graphHadSize = false
        }
      }
    })
    graphResizeObserver.observe(graphEl)
  }

  // Dynamically index visible explorer items so their width adapts
  // to the -12deg sheared background plate and their depth nesting level.
  const updateExplorerItemIndices = () => {
    const explorer = document.querySelector(".explorer-content .explorer-ul")
    if (!explorer) return
    const items = explorer.querySelectorAll<HTMLElement>(".tree-item-self")
    let visibleIndex = 0
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      if (!item.closest(".folder-outer:not(.open)") && item.offsetParent !== null) {
        item.style.setProperty("--item-index", String(visibleIndex++))
      }
    }
  }

  let explorerObserver: MutationObserver | null = null
  let observedExplorerUl: Element | null = null

  const observeExplorer = () => {
    const explorerUl = document.querySelector(".explorer-content .explorer-ul")
    if (!explorerUl) {
      explorerObserver?.disconnect()
      explorerObserver = null
      observedExplorerUl = null
      return
    }
    if (observedExplorerUl === explorerUl && explorerObserver) return
    explorerObserver?.disconnect()
    observedExplorerUl = explorerUl
    explorerObserver = new MutationObserver(() => {
      updateExplorerItemIndices()
    })
    explorerObserver.observe(explorerUl, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class"],
    })
  }

  // A real navigation lands on a fresh page: back to the content sub-page at
  // the top. Synthetic nav events carry detail.synthetic and must be ignored.
  let lastUrl = window.location.href
  document.addEventListener("nav", (e) => {
    if ((e as CustomEvent<{ synthetic?: boolean }>).detail?.synthetic) return
    applySavedSidebarState()
    observeExplorer()
    observeGraphContainer()
    setTimeout(updateExplorerItemIndices, 50)
    if (!mobileQuery.matches) return
    if (window.location.href === lastUrl) return
    lastUrl = window.location.href
    scrollMemory.clear()
    setMobileView("content")
  })

  // Crossing the breakpoint: entering desktop restores the remembered state,
  // leaving it clears the classes so the mobile tab views are unaffected.
  desktopQuery.addEventListener?.("change", (event) => {
    if (event.matches) {
      applySavedSidebarState()
      return
    }
    const el = root()
    if (!el) return
    el.classList.remove("left-sidebar-collapsed", "right-sidebar-collapsed")
    syncAllSidebarToggles()
  })

  mobileQuery.addEventListener?.("change", (event) => {
    if (event.matches) {
      if (root()?.dataset.mobileView === "left") placeSearchWidget("left")
    } else {
      placeSearchWidget("content")
    }
  })

  document.addEventListener("click", (e) => {
    const target = e.target as HTMLElement | null
    if (target?.closest(".folder-container, .folder-button, .folder-icon")) {
      requestAnimationFrame(updateExplorerItemIndices)
      setTimeout(updateExplorerItemIndices, 100)
      setTimeout(updateExplorerItemIndices, 320)
    }
  })

  setTimeout(() => {
    observeExplorer()
    observeGraphContainer()
    updateExplorerItemIndices()
  }, 0)
})()
