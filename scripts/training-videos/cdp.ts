/**
 * Pilotage minimal de Chrome par le protocole DevTools (sans dépendance).
 * Partagé par build.ts (tournage) et explore.ts (repérage des pages).
 */
import { spawn, type ChildProcess } from "node:child_process";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type Cookie = { name: string; value: string };

export class Browser {
  private proc!: ChildProcess;
  private ws!: WebSocket;
  private id = 0;
  private pending = new Map<number, (v: { result?: Record<string, unknown>; error?: { message: string } }) => void>();

  async open(profile: string, cookies: Cookie[], port = 9334) {
    this.proc = spawn(CHROME, [
      "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
      "--window-size=1920,1080", "--hide-scrollbars", "--mute-audio", "--lang=fr-FR", "--accept-lang=fr-FR,fr",
      // Sans --disable-gpu, chaque capture attend ~1,2 s une image du compositeur (Windows)
      "--disable-gpu", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding", "--disable-extensions", "--no-first-run",
      "--disable-features=Translate,BackForwardCache,CalculateNativeWinOcclusion", "about:blank",
    ], { stdio: "ignore" });
    let pages: { type: string; webSocketDebuggerUrl: string }[] = [];
    for (let i = 0; i < 60 && !pages.length; i++) {
      try {
        pages = ((await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as typeof pages).filter((p) => p.type === "page");
      } catch {
        await sleep(250);
      }
    }
    if (!pages.length) throw new Error("Chrome ne démarre pas");
    this.ws = new WebSocket(pages[0].webSocketDebuggerUrl);
    await new Promise((r) => (this.ws.onopen = r));
    this.ws.onmessage = (m) => {
      const d = JSON.parse(String(m.data));
      if (d.id && this.pending.has(d.id)) {
        this.pending.get(d.id)!(d);
        this.pending.delete(d.id);
      }
    };
    await this.send("Page.enable");
    await this.send("Network.enable");
    await this.send("Emulation.setLocaleOverride", { locale: "fr-FR" }).catch(() => undefined);
    await this.send("Emulation.setTimezoneOverride", { timezoneId: "Africa/Niamey" }).catch(() => undefined);
    await this.send("Network.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", acceptLanguage: "fr-FR,fr" }).catch(() => undefined);
    await this.setCookies(cookies);
  }

  async setCookies(cookies: Cookie[]) {
    await this.send("Network.clearBrowserCookies");
    for (const c of cookies) await this.send("Network.setCookie", { ...c, domain: "localhost", path: "/" });
  }

  async viewport(width: number, height: number, scale = 1, mobile = false) {
    await this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile });
    await this.send("Emulation.setTouchEmulationEnabled", { enabled: mobile });
  }

  send(method: string, params: Record<string, unknown> = {}) {
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      const i = ++this.id;
      this.pending.set(i, (d) => (d.error ? reject(new Error(`${method}: ${d.error.message}`)) : resolve(d.result ?? {})));
      this.ws.send(JSON.stringify({ id: i, method, params }));
    });
  }

  async eval<T>(expression: string): Promise<T> {
    const r = (await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })) as {
      result: { value: T };
      exceptionDetails?: { text: string; exception?: { description?: string } };
    };
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }

  /** Navigue et attend que la page soit chargée et stable. */
  async goto(url: string, settle = 900) {
    await this.send("Page.navigate", { url });
    for (let i = 0; i < 80; i++) {
      await sleep(150);
      try {
        if ((await this.eval<string>("document.readyState")) === "complete") break;
      } catch { /* navigation en cours */ }
    }
    await this.eval("document.fonts.ready.then(() => true)");
    await sleep(settle);
  }

  async shot(format: "jpeg" | "png" = "jpeg") {
    const r = (await this.send("Page.captureScreenshot", {
      format, quality: format === "jpeg" ? 93 : undefined, optimizeForSpeed: true,
    })) as { data: string };
    return Buffer.from(r.data, "base64");
  }

  close() {
    try { this.ws.close(); } catch { /* déjà fermé */ }
    this.proc?.kill();
  }
}

/**
 * Outils injectés dans la page : localisation d'éléments par leur texte visible
 * et actions « humaines » compatibles React (valeurs + événements).
 *
 * Localisateurs : "text:Ajouter un Pèlerin" (texte exact, sinon contenu),
 * "css:button.primary", "label:Téléphone" (champ associé au libellé),
 * "ph:Rechercher…" (placeholder), "title:Modifier" (title / aria-label),
 * suffixe "@2" pour la 2e occurrence.
 */
export const PAGE_HELPERS = String.raw`
(() => {
  if (window.__t) return true;
  const norm = (s) => (s || "").replace(/\s+/g, " ").trim().toLowerCase();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const st = getComputedStyle(el);
    return st.visibility !== "hidden" && st.display !== "none" && Number(st.opacity) > 0.05;
  };
  const all = (sel) => Array.from(document.querySelectorAll(sel)).filter(visible);
  function find(loc) {
    let n = 1;
    const m = loc.match(/^(.*)@(\d+|last)$/);
    if (m) { loc = m[1]; n = m[2] === "last" ? -1 : Number(m[2]); }
    const i = loc.indexOf(":");
    const kind = loc.slice(0, i), val = loc.slice(i + 1);
    let list = [];
    if (kind === "css") list = all(val);
    else if (kind === "ph") list = all("input,textarea").filter((e) => norm(e.placeholder).includes(norm(val)));
    else if (kind === "title") list = all("[title],[aria-label]").filter((e) => norm(e.getAttribute("title") || e.getAttribute("aria-label")) === norm(val));
    else if (kind === "label") {
      const labels = all("label,p,span,div").filter((e) => e.children.length <= 2 && norm(e.textContent).replace(/\s*\*$/, "") === norm(val).replace(/\s*\*$/, ""));
      for (const l of labels) {
        const f = l.htmlFor ? document.getElementById(l.htmlFor) : null;
        const field = f || l.querySelector("input,select,textarea") || l.parentElement?.querySelector("input,select,textarea");
        if (field && visible(field)) list.push(field);
      }
    } else if (kind === "text") {
      const want = norm(val);
      const els = all("button,a,[role=button],[role=tab],label,option,td,th,li,h1,h2,h3,h4,p,span,div,strong,select");
      const exact = els.filter((e) => norm(e.innerText || e.textContent) === want);
      const pool = exact.length ? exact : els.filter((e) => norm(e.innerText || e.textContent).includes(want));
      // l'élément le plus profond (pas ses ancêtres), en privilégiant les cliquables
      list = pool.filter((e) => !pool.some((o) => o !== e && e.contains(o)));
      const clickable = list.map((e) => e.closest("button,a,[role=button],[role=tab],label") || e);
      list = clickable.filter((e, k) => clickable.indexOf(e) === k);
    }
    else if (kind === "opt") list = all("select").filter((e) => Array.from(e.options).some((o) => norm(o.textContent).includes(norm(val))));
    else if (kind === "box") {
      // la carte (bloc arrondi) qui contient ce texte
      const inner = find("text:" + val);
      let e = inner;
      while (e && e.parentElement && !(/rounded/.test(e.className || "") && e.getBoundingClientRect().width >= 160 && e.getBoundingClientRect().height >= 56)) e = e.parentElement;
      list = [e || inner];
    }
    // Une fenêtre (modale) est ouverte : on cherche d'abord dedans
    const overlays = all(".fixed.inset-0");
    const top = overlays[overlays.length - 1];
    if (top && list.some((e) => top.contains(e))) list = list.filter((e) => top.contains(e));
    const el = n === -1 ? list[list.length - 1] : list[n - 1];
    if (!el) throw new Error("introuvable : " + loc + (m ? "@" + n : ""));
    return el;
  }
  const setValue = (el, value) => {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
    if (el.tagName !== "SELECT") el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  window.__t = {
    find,
    rect(loc) {
      const r = find(loc).getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    },
    click(loc) { const el = find(loc); el.scrollIntoView({ block: "nearest", inline: "nearest" }); el.click(); return true; },
    type(loc, text) { const el = find(loc); el.focus(); setValue(el, text); return true; },
    select(loc, text) {
      const el = find(loc);
      const opt = Array.from(el.options).find((o) => norm(o.textContent).includes(norm(text)) || o.value === text);
      if (!opt) throw new Error("option introuvable : " + text);
      setValue(el, opt.value);
      return true;
    },
    scroll(loc) { find(loc).scrollIntoView({ block: "center" }); return true; },
    blur() { document.activeElement && document.activeElement.blur(); return true; },
    inventory() {
      const out = [];
      const seen = new Set();
      for (const el of all("button,a,[role=button],[role=tab],input,select,textarea,h1,h2,h3,label")) {
        const r = el.getBoundingClientRect();
        const t = (el.innerText || el.value || "").replace(/\s+/g, " ").trim().slice(0, 70);
        const extra = [el.placeholder && "ph=" + el.placeholder, el.title && "title=" + el.title, el.getAttribute("aria-label") && "aria=" + el.getAttribute("aria-label"), el.tagName === "SELECT" && "opts=" + Array.from(el.options).map((o) => o.textContent.trim()).slice(0, 8).join("|"), el.tagName === "A" && el.getAttribute("href") && "href=" + el.getAttribute("href")].filter(Boolean).join(" ");
        const line = el.tagName.toLowerCase() + " " + Math.round(r.left) + "," + Math.round(r.top) + " " + JSON.stringify(t) + (extra ? " " + extra : "");
        if (!seen.has(line)) { seen.add(line); out.push(line); }
      }
      return out.join("\n");
    },
  };
  return true;
})()
`;
