import { createRequire as __createRequire } from "node:module";
const require = __createRequire(import.meta.url);

// plugins/explorer/src/components/Explorer.tsx
import { useId } from "preact/hooks";

// plugins/explorer/src/components/OverflowList.tsx
import { jsx, jsxs } from "preact/jsx-runtime";
var OverflowList = ({
  children,
  ...props
}) => {
  return /* @__PURE__ */ jsxs("ul", { ...props, class: [props.class, "overflow"].filter(Boolean).join(" "), id: props.id, children: [
    children,
    /* @__PURE__ */ jsx("li", { class: "overflow-end" })
  ] });
};
var numLists = 0;
var OverflowList_default = () => {
  const id = `list-${numLists++}`;
  return {
    OverflowList: (props) => /* @__PURE__ */ jsx(OverflowList, { ...props, id }),
    overflowListAfterDOMLoaded: `
document.addEventListener("nav", (e) => {
  if (e.detail && e.detail.synthetic) return
  const ul = document.getElementById("${id}")
  if (!ul) return

  const end = ul.querySelector(".overflow-end")
  if (!end) return

  const scrollContainer = ul.parentElement
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const parentUl = entry.target.parentElement
      if (!parentUl) return
      if (entry.isIntersecting) {
        parentUl.classList.remove("gradient-active")
      } else {
        parentUl.classList.add("gradient-active")
      }
    }
  }, scrollContainer ? { root: scrollContainer } : undefined)

  observer.observe(end)
  window.addCleanup(() => observer.disconnect())
})
`
  };
};

// node_modules/.pnpm/@quartz-community+utils@0.1.1_github-slugger@2.0.0_hast-util-to-jsx-runtime@2.3.6_preac_236326e92195e1478e36b265a65fb1bd/node_modules/@quartz-community/utils/dist/lang.js
function classNames(...classes) {
  return classes.filter(Boolean).join(" ");
}

// plugins/explorer/src/i18n/locales/en-US.ts
var en_US_default = {
  components: {
    explorer: {
      title: "Explorer"
    }
  }
};

// plugins/explorer/src/i18n/index.ts
var locales = {
  "en-US": en_US_default
};
function i18n(locale) {
  return locales[locale] || en_US_default;
}

// plugins/explorer/src/components/styles/explorer.scss
var explorer_default = "@media all and (max-width: 800px) {\n  .page > #quartz-body > :not(.sidebar.left:has(.explorer)) {\n    transition: transform 300ms ease-in-out;\n  }\n  .page > #quartz-body.lock-scroll > :not(.sidebar.left:has(.explorer)) {\n    transform: translateX(100dvw);\n    transition: transform 300ms ease-in-out;\n  }\n  .page > #quartz-body .sidebar.left:has(.explorer) {\n    box-sizing: border-box;\n    position: sticky;\n    background-color: var(--light);\n    padding: 1rem 0 1rem 0;\n    margin: 0;\n  }\n  .page > #quartz-body .hide-until-loaded ~ .explorer-content {\n    display: none;\n  }\n}\n\n.explorer {\n  display: flex;\n  flex-direction: column;\n  overflow-y: hidden;\n  min-height: 1.2rem;\n  flex: 0 1 auto;\n}\n.explorer.collapsed {\n  flex: 0 1 1.2rem;\n}\n.explorer.collapsed .fold {\n  transform: rotateZ(-90deg);\n}\n.explorer .fold {\n  margin-left: 0.5rem;\n  transition: transform 0.3s ease;\n  opacity: 0.8;\n}\n@media all and (max-width: 800px) {\n  .explorer {\n    order: -1;\n    height: initial;\n    overflow: hidden;\n    flex-shrink: 0;\n    align-self: flex-start;\n    margin-top: auto;\n    margin-bottom: auto;\n  }\n}\n.explorer button.mobile-explorer {\n  display: none;\n}\n.explorer button.desktop-explorer {\n  display: flex;\n}\n@media all and (max-width: 800px) {\n  .explorer button.mobile-explorer {\n    display: flex;\n  }\n  .explorer button.desktop-explorer {\n    display: none;\n  }\n}\n.explorer svg {\n  pointer-events: all;\n  transition: transform 0.35s ease;\n}\n.explorer svg > polyline {\n  pointer-events: none;\n}\n\nbutton.mobile-explorer,\nbutton.desktop-explorer {\n  background-color: transparent;\n  border: none;\n  text-align: left;\n  cursor: pointer;\n  padding: 0;\n  color: var(--dark);\n  display: flex;\n  align-items: center;\n}\nbutton.mobile-explorer h2,\nbutton.desktop-explorer h2 {\n  font-size: 1rem;\n  display: inline-block;\n  margin: 0;\n}\n\n.explorer-content {\n  list-style: none;\n  overflow: hidden;\n  overflow-y: auto;\n  margin-top: 0.5rem;\n}\n.explorer-content ul {\n  list-style: none;\n  margin: 0;\n  padding: 0;\n}\n.explorer-content ul.explorer-ul {\n  overscroll-behavior: contain;\n}\n.explorer-content ul li > a {\n  color: var(--dark);\n  opacity: 0.75;\n  pointer-events: all;\n}\n.explorer-content ul li > a.active {\n  opacity: 1;\n  color: var(--tertiary);\n}\n.explorer-content .folder-outer {\n  visibility: collapse;\n  display: grid;\n  grid-template-rows: 0fr;\n  transition-property: grid-template-rows, visibility;\n  transition-duration: 0.3s;\n  transition-timing-function: ease-in-out;\n}\n.explorer-content .folder-outer.open {\n  visibility: visible;\n  grid-template-rows: 1fr;\n}\n.explorer-content .folder-outer > ul {\n  overflow: hidden;\n  margin-left: 6px;\n  padding-left: 0.8rem;\n  border-left: 1px solid var(--lightgray);\n}\n\n.folder-container {\n  flex-direction: row;\n  display: flex;\n  align-items: center;\n  user-select: none;\n}\n.folder-container div > a {\n  color: var(--secondary);\n  font-family: var(--headerFont);\n  font-size: 0.95rem;\n  font-weight: 600;\n  line-height: 1.5rem;\n  display: inline-block;\n}\n.folder-container div > a:hover {\n  color: var(--tertiary);\n}\n.folder-container div > button {\n  color: var(--dark);\n  background-color: transparent;\n  border: none;\n  text-align: left;\n  cursor: pointer;\n  padding-left: 0;\n  padding-right: 0;\n  display: flex;\n  align-items: center;\n  font-family: var(--headerFont);\n}\n.folder-container div > button span {\n  font-size: 0.95rem;\n  display: inline-block;\n  color: var(--secondary);\n  font-weight: 600;\n  margin: 0;\n  line-height: 1.5rem;\n  pointer-events: none;\n}\n\n.folder-icon {\n  margin-right: 5px;\n  color: var(--secondary);\n  cursor: pointer;\n  transition: transform 0.3s ease;\n  backface-visibility: visible;\n  flex-shrink: 0;\n}\nli:has(> .folder-outer:not(.open)) > .folder-container > svg {\n  transform: rotate(-90deg);\n}\n.folder-icon:hover {\n  color: var(--tertiary);\n}\n\n@media all and (max-width: 800px) {\n  .explorer.collapsed {\n    flex: 0 0 34px;\n  }\n  .explorer.collapsed > .explorer-content {\n    transform: translateX(-100vw);\n    visibility: hidden;\n  }\n  .explorer:not(.collapsed) {\n    flex: 0 0 34px;\n  }\n  .explorer:not(.collapsed) > .explorer-content {\n    transform: translateX(0);\n    visibility: visible;\n  }\n  .explorer .explorer-content {\n    box-sizing: border-box;\n    z-index: 100;\n    position: absolute;\n    top: 0;\n    left: 0;\n    margin-top: 0;\n    background-color: var(--light);\n    max-width: 100vw;\n    width: 100vw;\n    transform: translateX(-100vw);\n    transition:\n      transform 200ms ease,\n      visibility 200ms ease;\n    overflow: hidden;\n    padding: 4rem 0 2rem 0;\n    height: 100dvh;\n    max-height: 100dvh;\n    visibility: hidden;\n  }\n  .explorer .mobile-explorer {\n    margin: 0;\n    padding: 5px;\n    z-index: 101;\n  }\n  .explorer .mobile-explorer.hide-until-loaded {\n    display: none;\n  }\n  .explorer .mobile-explorer .lucide-menu {\n    stroke: var(--darkgray);\n  }\n}\n\n@media all and (max-width: 800px) {\n  .mobile-no-scroll .explorer-content > .explorer-ul {\n    overscroll-behavior: contain;\n  }\n}\n";

// plugins/explorer/src/components/scripts/explorer.inline.ts
var explorer_inline_default = 'var V=Object.hasOwnProperty;function v(u){let e=R(O(u,"index"),!0);return e.length===0?"/":e}function W(){return typeof document>"u"?"":document.body?.dataset?.basepath??""}function N(u,e){let t=e??W(),r=u.startsWith("/")?u:"/"+u;return t+r}function P(u,e){return u===e||u.endsWith("/"+e)}function O(u,e){return P(u,e)&&(u=u.slice(0,-e.length)),u}function R(u,e){return u.startsWith("/")&&(u=u.substring(1)),!e&&u.endsWith("/")&&(u=u.slice(0,-1)),u}var L=class u{constructor(e,t){this.children=[],this.slugSegments=e,this.data=t||null,this.isFolder=!1,this.fileSegmentHint=null,this.displayNameOverride=void 0}get displayName(){return this.displayNameOverride!==void 0?this.displayNameOverride:(this.data?.title==="index"?void 0:this.data?.title)||this.fileSegmentHint||this.slugSegment||""}set displayName(e){this.displayNameOverride=e}get slug(){let e=this.slugSegments.join("/");return this.isFolder?e+"/index":e}get slugSegment(){return this.slugSegments[this.slugSegments.length-1]||""}makeChild(e,t){let r=[...this.slugSegments,e[0]],i=new u(r,t);return this.children.push(i),i}insert(e,t){if(e.length===0)return;this.isFolder=!0;let r=e[0];if(e.length===1)r==="index"?this.data||(this.data=t):this.makeChild(e,t);else{let i=this.children.find(n=>n.slugSegment===r);i||(i=this.makeChild(e,void 0));let D=(t.filePath||t.slug||"").split("/");i.fileSegmentHint=D[D.length-e.length],i.insert(e.slice(1),t)}}add(e){this.insert(e.slug.split("/"),e)}sort(e){this.children.sort(e),this.children.forEach(t=>t.sort(e))}filter(e){this.children=this.children.filter(e),this.children.forEach(t=>t.filter(e))}map(e){e(this),this.children.forEach(t=>t.map(e))}static fromEntries(e){let t=new u([],null);return e.forEach(([,r])=>t.add(r)),t}},j=(u,e)=>!u.isFolder&&!e.isFolder||u.isFolder&&e.isFolder?u.displayName.localeCompare(e.displayName,void 0,{numeric:!0,sensitivity:"base"}):!u.isFolder&&e.isFolder?1:-1,q=u=>u.slugSegment!=="tags";function H(u,e,t,r){return t&&u.filter(t),r&&u.map(r),e&&u.sort(e),u}async function U(u){try{console.log("[Explorer] Fetching content index...");let e=await fetchData;if(console.log("[Explorer] Fetched data keys:",Object.keys(e).slice(0,5)),!e)return console.error("[Explorer] No data received"),null;let t=e.content||e,r=Object.entries(t);if(console.log("[Explorer] Entry count:",r.length),r.length===0)return console.warn("[Explorer] No content entries found"),null;let i=L.fromEntries(r);console.log("[Explorer] Trie root children:",i.children.length);let D=j,n=q,a=null;if(u)try{let E=JSON.parse(u);E.sortFn&&(D=new Function("a","b","return ("+E.sortFn+")(a, b)")),E.filterFn&&(n=new Function("node","return ("+E.filterFn+")(node)")),E.mapFn&&(a=new Function("node","("+E.mapFn+")(node)"))}catch(E){console.error("Error parsing data functions:",E)}return H(i,D,n,a)}catch(e){return console.error("Error building file trie:",e),null}}var w=0;function k(u,e,t,r,i,D=""){let n=document.getElementById("template-folder"),a=document.getElementById("template-file");if(!n||!a)return;let E=D?D+"/"+u.slugSegment:u.slugSegment,y=v(t);if(u.isFolder){let s=n.content.cloneNode(!0),C=s.querySelector(".folder-container"),d=s.querySelector(".folder-button"),h=s.querySelector(".folder-title"),m=s.querySelector(".folder-outer"),x=s.querySelector(".content");if(h&&(h.textContent=u.displayName||u.slugSegment),C&&(C.dataset.folderpath=u.slug),r==="link"&&d){let o=document.createElement("a");o.className=d.className;let c=v(u.slug);o.href=N(c||""),h?o.appendChild(h):o.textContent=u.displayName||u.slugSegment,d.replaceWith(o),d=o}let b=i[u.slug]!==void 0?i[u.slug]:!1,F=v(u.slug),l=F&&F===y.slice(0,F.length);if((!b||l)&&m&&m.classList.add("open"),u.children&&u.children.length>0&&x)for(let o of u.children)k(o,x,t,r,i,E);e.appendChild(s)}else if(u.data){let s=a.content.cloneNode(!0),C=s.querySelector("a");C&&(C.href=N(u.data.slug),C.textContent=u.displayName||u.slugSegment,u.data.slug===t&&C.classList.add("active","is-active")),e.appendChild(s)}}async function T(u){if(u?.detail?.synthetic)return;let e=++w;try{console.log("[Explorer] Nav event received, generation:",e);let t=(u.detail?.url||"").replace(/^\\/+/,""),r=document.querySelectorAll("div.explorer");console.log("[Explorer] Found",r.length,"explorers");let i={};try{JSON.parse(localStorage.getItem("fileTree")||"[]").forEach(n=>{i[n.path]=n.collapsed})}catch(D){console.error("[Explorer] Error loading saved state:",D)}for(let D of r){let n=D.querySelector(".explorer-ul");if(!n){console.warn("[Explorer] No explorer-ul found");continue}let a=n.querySelector(":scope > .overflow-end")||(()=>{let F=document.createElement("li");return F.className="overflow-end",F})();n.replaceChildren(a);let E=D.dataset.dataFns,y=D.dataset.behavior||"collapse";console.log("[Explorer] Starting tree build...");let s=await U(E);if(e===w){if(console.log("[Explorer] Render generation is current, rendering tree"),console.log("[Explorer] Trie result:",s?"success":"null"),s&&s.children&&s.children.length>0){n.replaceChildren(),console.log("[Explorer] Rendering",s.children.length,"children");for(let l of s.children)k(l,n,t,y,i,"");n.appendChild(a),console.log("[Explorer] Render complete, final list length:",n.children.length)}else n.replaceChildren(a),console.warn("[Explorer] No trie or empty children");let F=sessionStorage.getItem("explorerScrollTop");if(F)n.scrollTop=parseInt(F,10);else{let l=n.querySelector(".active");l&&l.scrollIntoView({behavior:"smooth"})}}else console.log("[Explorer] Stale render generation, skipping tree render");let C=e===w,d=[],h=D.getElementsByClassName("explorer-toggle");if(!C)continue;for(let F of h){let l=function(){let o=this.closest(".explorer");if(!o)return;let c=o.classList.toggle("collapsed"),B=o.querySelector(".explorer-content");B&&B.setAttribute("aria-expanded",c?"false":"true"),this.setAttribute("aria-expanded",c?"false":"true"),c?document.documentElement.classList.remove("mobile-no-scroll"):document.documentElement.classList.add("mobile-no-scroll")};F.addEventListener("click",l),d.push(()=>F.removeEventListener("click",l))}let m=D.getElementsByClassName("folder-icon");if(!C)continue;for(let F of m){let l=function(o){o.stopPropagation();let c=this.parentElement;if(!c)return;let B=c.nextElementSibling;if(!B)return;B.classList.toggle("open");let g=!B.classList.contains("open"),p=c.dataset.folderpath;if(D.dataset.savestate!=="false")try{let A=JSON.parse(localStorage.getItem("fileTree")||"[]"),f=A.findIndex(S=>S.path===p);f>=0?A[f].collapsed=g:A.push({path:p,collapsed:g}),localStorage.setItem("fileTree",JSON.stringify(A))}catch(A){console.error("[Explorer] Error saving state:",A)}};F.addEventListener("click",l),d.push(()=>F.removeEventListener("click",l))}let x=D.getElementsByClassName("folder-button");if(!C)continue;for(let F of x){let l=function(o){let c=this.closest(".folder-container");if(!c)return;let B=D.dataset.behavior||"collapse",g=c.nextElementSibling,p=c.dataset.folderpath;if(B!=="link"){if(o.stopPropagation(),!g)return;g.classList.toggle("open");let A=!g.classList.contains("open");if(D.dataset.savestate!=="false")try{let f=JSON.parse(localStorage.getItem("fileTree")||"[]"),S=f.findIndex(I=>I.path===p);S>=0?f[S].collapsed=A:f.push({path:p,collapsed:A}),localStorage.setItem("fileTree",JSON.stringify(f))}catch(f){console.error("[Explorer] Error saving state:",f)}}};F.addEventListener("click",l),d.push(()=>F.removeEventListener("click",l))}let b=D.getElementsByClassName("folder-container");if(C){for(let F of b){let l=function(o){if(D.dataset.behavior!=="link"||o.target.closest(".folder-icon")||o.target.closest("a"))return;let c=F.querySelector("a.folder-button");c&&c.click()};F.addEventListener("click",l),d.push(()=>F.removeEventListener("click",l))}typeof window<"u"&&window.addCleanup&&window.addCleanup(()=>d.forEach(F=>F()))}}for(let D of document.getElementsByClassName("explorer")){let n=D.querySelector(".mobile-explorer");if(n&&(n.classList.remove("hide-until-loaded"),n.checkVisibility&&n.checkVisibility())){D.classList.add("collapsed");let a=D.querySelector(".explorer-content");a&&a.setAttribute("aria-expanded","false"),document.documentElement.classList.remove("mobile-no-scroll")}}}catch(t){console.error("[Explorer] Fatal error in nav handler:",t)}}document.addEventListener("nav",T);document.addEventListener("render",T);document.addEventListener("prenav",()=>{let u=document.querySelector(".explorer-ul");u&&sessionStorage.setItem("explorerScrollTop",u.scrollTop.toString())});\n';

// plugins/explorer/src/components/Explorer.tsx
import { jsx as jsx2, jsxs as jsxs2 } from "preact/jsx-runtime";
var defaultOptions = {
  folderDefaultState: "collapsed",
  folderClickBehavior: "link",
  useSavedState: true,
  mapFn: (node) => {
    return node;
  },
  sortFn: (a, b) => {
    if (!a.isFolder && !b.isFolder || a.isFolder && b.isFolder) {
      return (a.displayName || "").localeCompare(b.displayName || "", void 0, {
        numeric: true,
        sensitivity: "base"
      });
    }
    if (!a.isFolder && b.isFolder) {
      return 1;
    }
    return -1;
  },
  filterFn: (node) => node.slugSegment !== "tags",
  order: ["filter", "map", "sort"]
};
function concatenateResources(...resources) {
  return resources.filter((r) => !!r).join("\n");
}
var Explorer_default = ((userOpts) => {
  const opts = { ...defaultOptions, ...userOpts };
  const { OverflowList: OverflowList2, overflowListAfterDOMLoaded } = OverflowList_default();
  const ExplorerComponent = (props) => {
    const { cfg } = props;
    const displayClass = props.displayClass;
    const id = `explorer-${useId()}`;
    return /* @__PURE__ */ jsxs2(
      "div",
      {
        class: classNames(displayClass, "explorer", "nav-files-container"),
        "data-behavior": opts.folderClickBehavior,
        "data-collapsed": opts.folderDefaultState,
        "data-savestate": opts.useSavedState,
        "data-data-fns": JSON.stringify({
          order: opts.order,
          sortFn: opts.sortFn?.toString(),
          filterFn: opts.filterFn?.toString(),
          mapFn: opts.mapFn?.toString()
        }),
        children: [
          /* @__PURE__ */ jsx2(
            "button",
            {
              type: "button",
              class: "explorer-toggle mobile-explorer hide-until-loaded",
              "data-mobile": true,
              "aria-controls": id,
              "aria-label": i18n(cfg?.locale ?? "en-US").components.explorer.title,
              children: /* @__PURE__ */ jsxs2(
                "svg",
                {
                  xmlns: "http://www.w3.org/2000/svg",
                  width: "24",
                  height: "24",
                  viewBox: "0 0 24 24",
                  "stroke-width": "2",
                  "stroke-linecap": "round",
                  "stroke-linejoin": "round",
                  class: "lucide-menu",
                  children: [
                    /* @__PURE__ */ jsx2("line", { x1: "4", x2: "20", y1: "12", y2: "12" }),
                    /* @__PURE__ */ jsx2("line", { x1: "4", x2: "20", y1: "6", y2: "6" }),
                    /* @__PURE__ */ jsx2("line", { x1: "4", x2: "20", y1: "18", y2: "18" })
                  ]
                }
              )
            }
          ),
          /* @__PURE__ */ jsx2("div", { id, class: "explorer-content", "aria-expanded": false, role: "group", children: /* @__PURE__ */ jsx2(OverflowList2, { class: "explorer-ul" }) }),
          /* @__PURE__ */ jsx2("template", { id: "template-file", children: /* @__PURE__ */ jsx2("li", { children: /* @__PURE__ */ jsx2("a", { href: "#", class: "nav-file-title tree-item-self" }) }) }),
          /* @__PURE__ */ jsx2("template", { id: "template-folder", children: /* @__PURE__ */ jsxs2("li", { children: [
            /* @__PURE__ */ jsxs2("div", { class: "folder-container nav-folder-title tree-item-self", children: [
              /* @__PURE__ */ jsx2(
                "svg",
                {
                  xmlns: "http://www.w3.org/2000/svg",
                  width: "12",
                  height: "12",
                  viewBox: "5 8 14 8",
                  fill: "none",
                  stroke: "currentColor",
                  "stroke-width": "2",
                  "stroke-linecap": "round",
                  "stroke-linejoin": "round",
                  class: "folder-icon nav-folder-collapse-indicator collapse-icon",
                  children: /* @__PURE__ */ jsx2("polyline", { points: "6 9 12 15 18 9" })
                }
              ),
              /* @__PURE__ */ jsx2("div", { children: /* @__PURE__ */ jsx2("button", { class: "folder-button", children: /* @__PURE__ */ jsx2("span", { class: "folder-title" }) }) })
            ] }),
            /* @__PURE__ */ jsx2("div", { class: "folder-outer", children: /* @__PURE__ */ jsx2("ul", { class: "content tree-item-children" }) })
          ] }) })
        ]
      }
    );
  };
  ExplorerComponent.css = explorer_default;
  ExplorerComponent.afterDOMLoaded = concatenateResources(explorer_inline_default, overflowListAfterDOMLoaded);
  return ExplorerComponent;
});
export {
  Explorer_default as Explorer
};
//# sourceMappingURL=index.js.map
