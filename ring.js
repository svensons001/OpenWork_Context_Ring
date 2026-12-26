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
        <strong style="font-size:12.5px;letter-spacing:.02em">Kontext</strong>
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
        ${pct === null ? "Kein Messwert" : pct >= 90 ? "Kompaktierung steht an – jetzt manuell zusammenfassen" : pct >= 80 ? "Kompaktierung rückt näher" : "Genug Platz im Kontext"}
      </div>
      ${row("Bis Auto-Kompaktierung", data && data.until_auto !== null && data.until_auto !== undefined ? `${fmt(data.until_auto)} (bei ${fmt(data.auto_at)})` : "–")}
      <div style="color:#6b7280;margin:8px 0 2px">Letzte Anfrage</div>
      ${row("Eingabe (neu)", fmt(last.input))}
      ${row("Cache gelesen", fmt(last.cache_read))}
      ${row("Cache geschrieben", fmt(last.cache_write))}
      ${row("Antwort", fmt(last.output))}
      ${last.reasoning ? row("Denken", fmt(last.reasoning)) : ""}
      <div style="color:#6b7280;margin:10px 0 2px">Sitzung gesamt</div>
      ${row("Eingabe", fmt(totals.input))}
      ${row("Cache gelesen", fmt(totals.cache_read))}
      ${row("Antwort", fmt(totals.output))}
      ${row("Kosten", money(totals.cost))}
      <div style="color:#6b7280;margin:10px 0 2px">Verlauf</div>
      ${row("Deine Nachrichten", counts.user ?? "–")}
      ${row("Antworten", counts.assistant ?? "–")}
      ${row("Kompaktierungen", counts.compaction ?? 0)}
      <div style="margin-top:10px;color:#4b5563;font-size:10.5px">Manuell: Befehl „Session kompaktieren“ · Klick daneben oder Esc schließt</div>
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

  const isVisible = (el) => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight;
  };

  const modelTokens = (modelId) =>
    String(modelId || "")
      .toLowerCase()
      .split(/[^a-z0-9.]+/)
      .filter((token) => token.length > 2);

  const findAnchor = (modelId) => {
    const tokens = modelTokens(modelId);
    const candidates = [];
    for (const node of document.querySelectorAll('button,[role="button"],[aria-haspopup]')) {
      if (!isVisible(node)) continue;
      const rect = node.getBoundingClientRect();
      if (rect.top < innerHeight * 0.55) continue;
      const text = (node.textContent || "").trim().toLowerCase();
      if (!text || text.length > 60) continue;
      let score = 0;
      for (const token of tokens) if (text.includes(token)) score += 1;
      candidates.push({ node, rect, score });
    }
    candidates.sort((a, b) => b.score - a.score || b.rect.top - a.rect.top);
    return candidates.length && candidates[0].score > 0 ? candidates[0].node : null;
  };

  const position = () => {
    if (!ringEl) return;
    if (anchorEl && document.body.contains(anchorEl) && isVisible(anchorEl)) {
      const rect = anchorEl.getBoundingClientRect();
      ringEl.style.left = `${Math.round(rect.right + 8)}px`;
      ringEl.style.top = `${Math.round(rect.top + rect.height / 2 - 9)}px`;
    } else {
      ringEl.style.left = `${innerWidth - 96}px`;
      ringEl.style.top = `${innerHeight - 58}px`;
    }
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
    ringEl.title = `Kontext: ${fmt(data.used)} / ${fmt(data.limit)} (${pct.toFixed(1)} %) — Klick für Details`;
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
