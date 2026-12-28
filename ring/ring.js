/* Context ring + details panel for the patched OpenWork copy.
 * Ring sits right of the model chip; clicking it opens the context overview.
 */
(() => {
  const HELPER = "http://127.0.0.1:8799";
  const POLL_MS = 5000;
  let anchorEl = null;
  let ringEl = null;
  let panelEl = null;
  let labelEl = null;
  let arcEl = null;
  let lastData = null;
  let open = false;

  const sessionId = () => {
    const text = `${location.pathname}${location.hash}`;
    const match = text.match(/ses_[A-Za-z0-9]+/);
    return match ? match[0] : null;
  };

  const fmt = (value) => {
    if (value === null || value === undefined) return "–";
    const n = Number(value);
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)} Mio.`;
    if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
    return String(n);
  };

  const money = (value) => (value ? `$${Number(value).toFixed(2)}` : "–");

  const report = (payload) => {
    try {
      fetch(`${HELPER}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }).catch(() => {});
    } catch (_) {}
  };

  const buildRing = () => {
    const wrap = document.createElement("div");
    wrap.id = "oc-context-ring";
    wrap.style.cssText = [
      "position:fixed",
      "z-index:2147483000",
      "display:none",
      "align-items:center",
      "gap:6px",
      "font:500 11px/1 ui-sans-serif,system-ui,sans-serif",
      "color:#9ca3af",
      "cursor:pointer",
      "user-select:none",
    ].join(";");

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "18");
    svg.setAttribute("height", "18");
    svg.setAttribute("viewBox", "0 0 20 20");
    svg.style.transform = "rotate(-90deg)";

    const track = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    track.setAttribute("cx", "10");
    track.setAttribute("cy", "10");
    track.setAttribute("r", "8");
    track.setAttribute("fill", "none");
    track.setAttribute("stroke", "#374151");
    track.setAttribute("stroke-width", "2.5");

    const arc = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    arc.setAttribute("cx", "10");
    arc.setAttribute("cy", "10");
    arc.setAttribute("r", "8");
    arc.setAttribute("fill", "none");
    arc.setAttribute("stroke", "#34d399");
    arc.setAttribute("stroke-width", "2.5");
    arc.setAttribute("stroke-linecap", "round");
    arc.setAttribute("stroke-dasharray", "50.27");
    arc.setAttribute("stroke-dashoffset", "50.27");

    svg.appendChild(track);
    svg.appendChild(arc);

    const label = document.createElement("span");
    label.style.cssText = "font-variant-numeric:tabular-nums;white-space:nowrap";

    wrap.appendChild(svg);
    wrap.appendChild(label);
    wrap.addEventListener("click", (event) => {
      event.stopPropagation();
      togglePanel();
    });
    document.body.appendChild(wrap);

    ringEl = wrap;
    labelEl = label;
    arcEl = arc;
  };

  const row = (label, value) => `
    <div style="display:flex;justify-content:space-between;gap:18px;padding:2px 0">
      <span style="color:#9ca3af">${label}</span>
      <span style="color:#e5e7eb;font-variant-numeric:tabular-nums">${value}</span>
    </div>`;

  const buildPanel = () => {
    const panel = document.createElement("div");
    panel.id = "oc-context-panel";
    panel.style.cssText = [
      "position:fixed",
      "z-index:2147483001",
      "display:none",
      "width:320px",
      "padding:14px 16px",
      "border-radius:14px",
      "background:#111827",
      "border:1px solid #1f2937",
      "box-shadow:0 18px 40px rgba(0,0,0,.45)",
      "color:#e5e7eb",
      "font:400 12px/1.45 ui-sans-serif,system-ui,sans-serif",
    ].join(";");
    panel.addEventListener("click", (event) => event.stopPropagation());
    document.body.appendChild(panel);
    panelEl = panel;
    return panel;
  };

  const renderPanel = (data) => {
    if (!panelEl) buildPanel();
    const pct = data && data.pct !== null && data.pct !== undefined ? data.pct : null;
    const used = data && data.used ? data.used : null;
    const limit = data && data.limit ? data.limit : null;
    const last = (data && data.last) || {};
    const totals = (data && data.totals) || {};
    const counts = (data && data.counts) || {};
    const barWidth = pct === null ? 0 : Math.max(0, Math.min(100, pct));
    const barColor = pct >= 90 ? "#f87171" : pct >= 80 ? "#fbbf24" : "#34d399";

    panelEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <strong style="font-size:12.5px;letter-spacing:.02em">Context</strong>
        <span style="color:#6b7280">${data && data.model ? `${data.provider || ""} / ${data.model}` : ""}</span>
      </div>
      <div style="height:6px;border-radius:3px;background:#1f2937;overflow:hidden;margin-bottom:8px">
        <div style="height:100%;width:${barWidth}%;background:${barColor}"></div>
      </div>
      <div style="display:flex;justify-content:space-between;margin-bottom:12px">
        <span style="color:#e5e7eb;font-variant-numeric:tabular-nums">${fmt(used)} / ${fmt(limit)}</span>
        <span style="color:${barColor};font-variant-numeric:tabular-nums">${pct === null ? "–" : `${pct.toFixed(1)} %`}</span>
      </div>
      <div style="margin:0 0 10px;padding:8px 10px;border-radius:9px;background:${pct !== null && pct >= 90 ? "#3b1414" : pct !== null && pct >= 80 ? "#3a2c0f" : "#141b24"};color:${barColor};font-size:11.5px">
        ${pct === null ? "No reading" : pct >= 90 ? "Compaction due – summarise now" : pct >= 80 ? "Compaction approaching" : "Plenty of context left"}
      </div>
      ${row("Until auto-compaction", data && data.until_auto !== null && data.until_auto !== undefined ? `${fmt(data.until_auto)} (bei ${fmt(data.auto_at)})` : "–")}
      <div style="color:#6b7280;margin:8px 0 2px">Last request</div>
      ${row("Input (new)", fmt(last.input))}
      ${row("Cache read", fmt(last.cache_read))}
      ${row("Cache written", fmt(last.cache_write))}
      ${row("Output", fmt(last.output))}
      ${last.reasoning ? row("Reasoning", fmt(last.reasoning)) : ""}
      <div style="color:#6b7280;margin:10px 0 2px">Session total</div>
      ${row("Input", fmt(totals.input))}
      ${row("Cache read", fmt(totals.cache_read))}
      ${row("Output", fmt(totals.output))}
      ${row("Cost", money(totals.cost))}
      <div style="color:#6b7280;margin:10px 0 2px">History</div>
      ${row("Your messages", counts.user ?? "–")}
      ${row("Answers", counts.assistant ?? "–")}
      ${row("Compactions", counts.compaction ?? 0)}
      <div style="margin-top:10px;color:#4b5563;font-size:10.5px">Manual: run the \u201ccompact session\u201d command \u00b7 click outside or Esc closes</div>
    `;
  };

  const placePanel = () => {
    if (!panelEl || !ringEl) return;
    const rect = ringEl.getBoundingClientRect();
    const width = 320;
    let left = rect.left - width + rect.width;
    if (left < 12) left = 12;
    if (left + width > innerWidth - 12) left = innerWidth - width - 12;
    let top = rect.top - 12;
    const height = panelEl.offsetHeight || 300;
    top = rect.top - height - 12;
    if (top < 12) top = rect.bottom + 12;
    panelEl.style.left = `${Math.round(left)}px`;
    panelEl.style.top = `${Math.round(top)}px`;
  };

  const showPanel = async () => {
    open = true;
    renderPanel(lastData);
    panelEl.style.display = "block";
    placePanel();
    const id = sessionId();
    if (id) {
      try {
        const response = await fetch(`${HELPER}/context?session=${encodeURIComponent(id)}`, { cache: "no-store" });
        lastData = await response.json();
        renderPanel(lastData);
        placePanel();
      } catch (_) {}
    }
  };

  const hidePanel = () => {
    open = false;
    if (panelEl) panelEl.style.display = "none";
  };

  const togglePanel = () => (open ? hidePanel() : showPanel());

  const COMPOSER_BUTTONS = 'button,[role="button"],[aria-haspopup]';
  let composerEl = null;
  let composerInputEl = null;

  const isVisible = (el) => {
    if (!(el instanceof Element)) return false;
    const rect = el.getBoundingClientRect();
    if (
      rect.width <= 0 ||
      rect.height <= 0 ||
      rect.bottom <= 0 ||
      rect.top >= innerHeight ||
      rect.right <= 0 ||
      rect.left >= innerWidth
    ) return false;
    const style = getComputedStyle(el);
    return style.visibility !== "hidden" && style.display !== "none" && style.opacity !== "0";
  };

  const modelTokens = (modelId) =>
    String(modelId || "")
      .toLowerCase()
      .split(/[^a-z0-9.]+/)
      .filter((token) => token.length > 2);

  const rectDistance = (a, b) => {
    const dx = Math.max(a.left - b.right, b.left - a.right, 0);
    const dy = Math.max(a.top - b.bottom, b.top - a.bottom, 0);
    return Math.hypot(dx, dy);
  };

  const findComposer = () => {
    const editors = Array.from(document.querySelectorAll('textarea,[contenteditable="true"]'))
      .filter(isVisible)
      .map((el) => ({ el, rect: el.getBoundingClientRect() }))
      .filter(({ rect }) => rect.bottom > innerHeight * 0.5 && rect.top < innerHeight)
      .sort((a, b) => b.rect.bottom - a.rect.bottom);

    for (const { el: input } of editors) {
      const form = input.closest("form");
      if (form && isVisible(form) && form.querySelector(COMPOSER_BUTTONS)) {
        return { root: form, input, rect: form.getBoundingClientRect() };
      }

      let node = input.parentElement;
      let fallback = null;
      for (let depth = 0; node && node !== document.body && node !== document.documentElement && depth < 12; depth += 1) {
        if (isVisible(node)) {
          const rect = node.getBoundingClientRect();
          if (rect.bottom > innerHeight * 0.5 && rect.top < innerHeight && rect.height <= innerHeight * 0.9) {
            if (!fallback) fallback = node;
            if (node.querySelector(COMPOSER_BUTTONS)) {
              return { root: node, input, rect };
            }
          }
        }
        node = node.parentElement;
      }
      if (fallback) return { root: fallback, input, rect: fallback.getBoundingClientRect() };
    }
    return null;
  };

  const findAnchor = (modelId) => {
    const composer = findComposer();
    composerEl = composer ? composer.root : null;
    composerInputEl = composer ? composer.input : null;
    if (!composer) return null;

    const tokens = modelTokens(modelId);
    const inputRect = composer.input.getBoundingClientRect();
    const buttons = Array.from(composer.root.querySelectorAll(COMPOSER_BUTTONS)).filter(isVisible);
    const modelChips = [];

    for (const node of buttons) {
      const rect = node.getBoundingClientRect();
      const distance = rectDistance(rect, inputRect);
      if (distance > 140) continue;
      const label = (node.getAttribute("aria-label") || "").trim().toLowerCase();
      const title = (node.getAttribute("title") || "").trim();
      const popup = (node.getAttribute("aria-haspopup") || "").trim().toLowerCase();
      if (label === "change model" || (popup === "dialog" && title && (node.textContent || "").trim())) {
        modelChips.push({ node, distance });
      }
    }
    modelChips.sort((a, b) => a.distance - b.distance);
    if (modelChips.length) return modelChips[0].node;

    const candidates = [];
    for (const node of buttons) {
      const rect = node.getBoundingClientRect();
      const distance = rectDistance(rect, inputRect);
      if (distance > 140) continue;
      const text = (node.textContent || "").trim().toLowerCase();
      if (!text || text.length > 60) continue;
      const words = text.split(/[^a-z0-9.]+/).filter(Boolean);
      const wordSet = new Set(words);
      let exact = 0;
      let partial = 0;
      for (const token of tokens) {
        if (wordSet.has(token)) exact += 1;
        else if (text.includes(token)) partial += 1;
      }
      const score = exact * 10 + partial;
      if (score > 0) candidates.push({ node, rect, distance, score });
    }

    candidates.sort((a, b) =>
      b.score - a.score ||
      a.distance - b.distance ||
      b.rect.top - a.rect.top
    );
    if (candidates.length) return candidates[0].node;
    return buttons.length ? buttons[buttons.length - 1] : null;
  };

  const position = () => {
    if (!ringEl) return;
    if (!composerEl || !document.body.contains(composerEl) || !isVisible(composerEl)) {
      const composer = findComposer();
      composerEl = composer ? composer.root : null;
      composerInputEl = composer ? composer.input : null;
    }
    if (!composerEl) {
      ringEl.style.display = "none";
      return;
    }

    const bounds = composerEl.getBoundingClientRect();
    const ringWidth = ringEl.offsetWidth || 64;
    const ringHeight = ringEl.offsetHeight || 18;
    let left;
    let top;

    if (anchorEl && composerEl.contains(anchorEl) && isVisible(anchorEl)) {
      const rect = anchorEl.getBoundingClientRect();
      left = rect.right + 8;
      top = rect.top + rect.height / 2 - ringHeight / 2;
    } else {
      left = bounds.right - ringWidth - 4;
      top = bounds.bottom - ringHeight - 4;
    }

    const minLeft = bounds.left + 4;
    const maxLeft = Math.max(minLeft, bounds.right - ringWidth - 4);
    const minTop = bounds.top + 4;
    const maxTop = Math.max(minTop, bounds.bottom - ringHeight - 4);
    left = Math.min(Math.max(left, minLeft), maxLeft);
    top = Math.min(Math.max(top, minTop), maxTop);

    ringEl.style.left = `${Math.round(left)}px`;
    ringEl.style.top = `${Math.round(top)}px`;
    if (open) placePanel();
  };

  const apply = (data) => {
    if (!ringEl || !data || !data.used || !data.limit) {
      if (ringEl) ringEl.style.display = "none";
      return;
    }
    ringEl.style.display = "inline-flex";
    const pct = Math.max(0, Math.min(100, (data.used / data.limit) * 100));
    const circumference = 50.27;
    arcEl.setAttribute("stroke-dashoffset", String(circumference * (1 - pct / 100)));
    arcEl.setAttribute("stroke", pct >= 90 ? "#f87171" : pct >= 80 ? "#fbbf24" : "#34d399");
    labelEl.textContent = `${pct.toFixed(0)}%`;
    ringEl.title = `Context: ${fmt(data.used)} / ${fmt(data.limit)} (${pct.toFixed(1)} %) \u2014 click for details`;
  };

  const tick = async () => {
    const id = sessionId();
    if (!id) return;
    try {
      const response = await fetch(`${HELPER}/context?session=${encodeURIComponent(id)}`, { cache: "no-store" });
      const data = await response.json();
      lastData = data;
      if (data && data.model) anchorEl = findAnchor(data.model);
      apply(data);
      position();
      if (open) renderPanel(data);
    } catch (error) {
      report({ kind: "error", message: String(error) });
    }
  };

  const boot = () => {
    if (!ringEl) buildRing();
    tick();
    setInterval(tick, POLL_MS);
    addEventListener("resize", position);
    addEventListener("scroll", position, true);
    document.addEventListener("click", () => open && hidePanel());
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && open) hidePanel();
    });
    report({ kind: "boot", href: location.href, session: sessionId() });
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => setTimeout(boot, 1200));
  } else {
    setTimeout(boot, 1200);
  }
})();
