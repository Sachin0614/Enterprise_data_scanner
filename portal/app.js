(function () {
  "use strict";

  const cfg = window.PORTAL_CONFIG;
  if (!cfg || !Array.isArray(cfg.modules)) {
    throw new Error("PORTAL_CONFIG is missing or invalid.");
  }

  const STORAGE_KEY_EXPANDED = "iwerk_portal_sidebar_expanded";

  const ICONS = {
    discovery:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/><path d="M8.5 11h5M11 8.5v5"/></svg>',
    workbench:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9"><ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v6c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8v-6"/><path d="M4.5 11.5v6c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8v-6"/></svg>',
    quality:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.85"><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg>',
    knowledge:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.85"><circle cx="6" cy="6" r="2.3"/><circle cx="18" cy="7" r="2.3"/><circle cx="12" cy="18" r="2.3"/><path d="M8 7l8-.5M7.2 8l3.6 8M16.8 9l-3.6 7"/></svg>',
    integrations:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.85"><path d="M9 7H6a4 4 0 0 0 0 8h3M15 7h3a4 4 0 0 1 0 8h-3M8 11h8"/></svg>',
    agents:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.85"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 4v5M12 15v5"/></svg>',
    studio:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.85"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><path d="M16.5 13v7M13 16.5h7"/></svg>',
    orchestration:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.85"><circle cx="12" cy="5" r="2.2"/><circle cx="5.5" cy="18" r="2.2"/><circle cx="18.5" cy="18" r="2.2"/><path d="M10.8 6.9L6.7 16.1M13.2 6.9l4.1 9.2M7.7 18h8.6"/></svg>',
    analytics:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.85"><path d="M4 19h16M7 15v-4M12 15V7M17 15v-6"/></svg>',
    governance:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.85"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    settings:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.85"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>',
    action:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.85"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    reload:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.85"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>',
    external:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.85"><path d="M14 3h7v7"/><path d="M10 14L21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/></svg>',
  };

  const els = {
    shell: document.getElementById("portal-root"),
    mobileBackdrop: document.getElementById("mobile-backdrop"),
    brandHomeBtn: document.getElementById("brand-home-btn"),
    brandMark: document.getElementById("brand-mark"),
    navActive: document.getElementById("nav-active"),
    railModulesBtn: document.getElementById("rail-modules-btn"),
    roadmapToggle: document.getElementById("roadmap-toggle"),
    roadmapCount: document.getElementById("roadmap-count"),
    roadmapList: document.getElementById("roadmap-list"),
    sidebarStatusDot: document.getElementById("sidebar-status-dot"),
    sidebarStatusText: document.getElementById("sidebar-status-text"),
    sidebarToggle: document.getElementById("sidebar-toggle"),
    railTooltip: document.getElementById("rail-tooltip"),
    modulesPopover: document.getElementById("modules-popover"),
    modulesPopoverClose: document.getElementById("modules-popover-close"),
    modulesPopoverGrid: document.getElementById("modules-popover-grid"),
    mobileMenuBtn: document.getElementById("mobile-menu-btn"),
    breadcrumbPlatform: document.getElementById("breadcrumb-platform"),
    breadcrumbModule: document.getElementById("breadcrumb-module"),
    cmdTrigger: document.getElementById("cmd-trigger"),
    statusPillBtn: document.getElementById("status-pill-btn"),
    statusDot: document.getElementById("status-dot"),
    statusPillText: document.getElementById("status-pill-text"),
    statusPopover: document.getElementById("status-popover"),
    statusRecheckBtn: document.getElementById("status-recheck-btn"),
    statusList: document.getElementById("status-list"),
    refreshBtn: document.getElementById("refresh-btn"),
    openDirectBtn: document.getElementById("open-direct-btn"),
    envBadge: document.getElementById("env-badge"),
    iframeHost: document.getElementById("iframe-host"),
    plannedPanel: document.getElementById("planned-panel"),
    plannedCategory: document.getElementById("planned-category"),
    plannedIcon: document.getElementById("planned-icon"),
    plannedTitle: document.getElementById("planned-title"),
    plannedDesc: document.getElementById("planned-desc"),
    plannedBackBtn: document.getElementById("planned-back-btn"),
    plannedWbBtn: document.getElementById("planned-wb-btn"),
    cmdBackdrop: document.getElementById("cmd-backdrop"),
    cmdInput: document.getElementById("cmd-input"),
    cmdResults: document.getElementById("cmd-results"),
  };

  const state = {
    activeId: cfg.defaultModuleId || cfg.modules[0].id,
    mountedFrames: new Map(), // id -> frame entry
    moduleHealth: new Map(), // id -> { status, detail }
    cmdEntries: [], // flat array for keyboard nav
    cmdIndex: 0,
  };

  function getModuleById(id) {
    return cfg.modules.find((m) => m.id === id) || cfg.modules[0];
  }

  function safeStorageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeStorageSet(key, val) {
    try {
      window.localStorage.setItem(key, val);
    } catch (_) {
      // Ignore storage access issues in strict privacy modes
    }
  }

  function isRailMode() {
    return !els.shell.classList.contains("is-expanded") && window.innerWidth > 768;
  }

  function applyBrand() {
    document.title = cfg.platformTitle;
    els.brandMark.textContent = cfg.brandMark;
    els.breadcrumbPlatform.textContent = cfg.platformTitle;
    els.envBadge.textContent = cfg.environment === "local" ? "Local" : "Live";

    const plannedCount = cfg.modules.filter((m) => m.group === "planned").length;
    els.roadmapCount.textContent = String(plannedCount);
    els.railModulesBtn.setAttribute(
      "data-tooltip",
      "Roadmap Modules (" + plannedCount + ")"
    );
  }

  function hideTooltip() {
    els.railTooltip.hidden = true;
  }

  function showTooltip(target) {
    if (!isRailMode()) return;
    const text = target.getAttribute("data-tooltip");
    if (!text) return;
    const rect = target.getBoundingClientRect();
    els.railTooltip.textContent = text;
    els.railTooltip.style.top = rect.top + rect.height / 2 + "px";
    els.railTooltip.style.left = rect.right + 10 + "px";
    els.railTooltip.hidden = false;
  }

  function bindTooltip(el) {
    el.addEventListener("mouseenter", () => showTooltip(el));
    el.addEventListener("focus", () => showTooltip(el));
    el.addEventListener("mouseleave", hideTooltip);
    el.addEventListener("blur", hideTooltip);
  }

  function setSidebarExpanded(expanded) {
    els.shell.classList.toggle("is-expanded", expanded);
    els.sidebarToggle.setAttribute("aria-expanded", String(expanded));
    els.sidebarToggle.setAttribute(
      "aria-label",
      expanded ? "Collapse sidebar" : "Expand sidebar"
    );
    els.sidebarToggle.setAttribute(
      "data-tooltip",
      expanded ? "Collapse sidebar" : "Expand sidebar"
    );
    hideTooltip();
    if (expanded) closeModulesPopover();
    safeStorageSet(STORAGE_KEY_EXPANDED, expanded ? "1" : "0");
  }

  function setMobileMenu(open) {
    els.shell.classList.toggle("is-mobile-open", open);
    els.mobileBackdrop.hidden = !open;
    if (open) {
      closeModulesPopover();
      closeStatusPopover();
    }
  }

  function closeModulesPopover() {
    els.modulesPopover.hidden = true;
    els.railModulesBtn.setAttribute("aria-expanded", "false");
  }

  function closeStatusPopover() {
    els.statusPopover.hidden = true;
    els.statusPillBtn.setAttribute("aria-expanded", "false");
  }

  function closeAllPopovers() {
    closeModulesPopover();
    closeStatusPopover();
    hideTooltip();
  }

  function createNavItem(mod) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.moduleId = mod.id;
    btn.setAttribute("data-tooltip", mod.label);
    btn.className = "nav-item-btn";
    if (mod.type === "planned") btn.classList.add("is-planned");
    if (mod.id === state.activeId) {
      btn.classList.add("is-active");
      btn.setAttribute("aria-current", "page");
    }

    const icon = document.createElement("span");
    icon.className = "nav-icon";
    icon.innerHTML = ICONS[mod.icon] || ICONS.discovery;

    const label = document.createElement("span");
    label.className = "nav-label";
    label.textContent = mod.label;

    btn.appendChild(icon);
    btn.appendChild(label);

    bindTooltip(btn);
    btn.addEventListener("click", () => {
      hideTooltip();
      selectModule(mod.id);
      setMobileMenu(false);
    });

    li.appendChild(btn);
    return li;
  }

  function renderModulesGrid() {
    const planned = cfg.modules.filter((m) => m.group === "planned");
    const categories = [];
    planned.forEach((m) => {
      const cat = m.category || "Platform";
      if (!categories.includes(cat)) categories.push(cat);
    });

    els.modulesPopoverGrid.replaceChildren();

    categories.forEach((cat) => {
      const groupWrap = document.createElement("div");
      const title = document.createElement("div");
      title.className = "module-group-title";
      title.textContent = cat;
      groupWrap.appendChild(title);

      const grid = document.createElement("div");
      grid.className = "module-grid";

      planned
        .filter((m) => (m.category || "Platform") === cat)
        .forEach((mod) => {
          const tile = document.createElement("button");
          tile.type = "button";
          tile.className = "module-tile";
          if (mod.id === state.activeId) tile.classList.add("is-active");

          const iconWrap = document.createElement("span");
          iconWrap.className = "module-tile-icon";
          iconWrap.innerHTML = ICONS[mod.icon] || ICONS.settings;

          const textWrap = document.createElement("span");
          textWrap.className = "module-tile-text";

          const lbl = document.createElement("div");
          lbl.className = "module-tile-label";
          lbl.textContent = mod.label;

          const desc = document.createElement("div");
          desc.className = "module-tile-desc";
          desc.textContent = mod.shortDesc || mod.description;

          textWrap.appendChild(lbl);
          textWrap.appendChild(desc);
          tile.appendChild(iconWrap);
          tile.appendChild(textWrap);

          tile.addEventListener("click", () => {
            selectModule(mod.id);
            closeModulesPopover();
          });

          grid.appendChild(tile);
        });

      groupWrap.appendChild(grid);
      els.modulesPopoverGrid.appendChild(groupWrap);
    });
  }

  function renderNav() {
    els.navActive.replaceChildren();
    els.roadmapList.replaceChildren();

    cfg.modules
      .filter((m) => m.group === "active")
      .forEach((m) => els.navActive.appendChild(createNavItem(m)));

    cfg.modules
      .filter((m) => m.group === "planned")
      .forEach((m) => els.roadmapList.appendChild(createNavItem(m)));

    const activeMod = getModuleById(state.activeId);
    els.railModulesBtn.classList.toggle(
      "is-soft-active",
      activeMod.type === "planned"
    );

    renderModulesGrid();
  }

  function updateStatusUI() {
    const activeMod = getModuleById(state.activeId);
    const activeInfo = state.moduleHealth.get(activeMod.id) || {
      status: activeMod.type === "planned" ? "idle" : "checking",
    };

    const pillLabels = {
      online: "Online",
      checking: "Checking",
      offline: "Offline",
      idle: "Planned",
    };

    els.statusPillBtn.className =
      "status-pill" +
      (activeInfo.status === "online"
        ? " is-online"
        : activeInfo.status === "checking"
        ? " is-checking"
        : activeInfo.status === "offline"
        ? " is-offline"
        : "");
    els.statusDot.className =
      "status-dot " +
      (activeInfo.status === "online"
        ? "is-online"
        : activeInfo.status === "checking"
        ? "is-checking"
        : activeInfo.status === "offline"
        ? "is-offline"
        : "");
    els.statusPillText.textContent = pillLabels[activeInfo.status] || "Ready";

    // Sidebar footer aggregate summary
    const iframeMods = cfg.modules.filter((m) => m.type === "iframe");
    let onlineCount = 0;
    let offlineCount = 0;
    let checkingCount = 0;

    els.statusList.replaceChildren();
    iframeMods.forEach((mod) => {
      const info = state.moduleHealth.get(mod.id) || {
        status: "idle",
        detail: "Loads when opened",
      };
      if (info.status === "online") onlineCount += 1;
      else if (info.status === "offline") offlineCount += 1;
      else if (info.status === "checking") checkingCount += 1;

      const row = document.createElement("div");
      row.className = "status-row";

      const left = document.createElement("div");
      const title = document.createElement("div");
      title.className = "status-row-title";
      title.textContent = mod.label;
      const sub = document.createElement("div");
      sub.className = "status-row-sub";
      sub.textContent = info.detail || mod.url;
      left.appendChild(title);
      left.appendChild(sub);

      const badge = document.createElement("span");
      badge.className = "status-badge is-" + info.status;
      badge.textContent = info.status;

      row.appendChild(left);
      row.appendChild(badge);
      els.statusList.appendChild(row);
    });

    if (offlineCount > 0) {
      els.sidebarStatusDot.className = "footer-dot is-offline";
      els.sidebarStatusText.textContent = offlineCount + " offline";
    } else if (checkingCount > 0) {
      els.sidebarStatusDot.className = "footer-dot is-checking";
      els.sidebarStatusText.textContent = "Checking...";
    } else if (onlineCount > 0) {
      els.sidebarStatusDot.className = "footer-dot is-online";
      els.sidebarStatusText.textContent =
        onlineCount + "/" + iframeMods.length + " online";
    } else {
      els.sidebarStatusDot.className = "footer-dot";
      els.sidebarStatusText.textContent = iframeMods.length + " modules";
    }
  }

  async function probeModuleHealth(mod) {
    if (!mod.healthUrl) {
      state.moduleHealth.set(mod.id, {
        status: "idle",
        detail: "Direct embed mode (no health probe)",
      });
      updateStatusUI();
      return;
    }

    state.moduleHealth.set(mod.id, {
      status: "checking",
      detail: "Checking " + mod.healthUrl,
    });
    updateStatusUI();

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(mod.healthUrl, {
        method: "GET",
        mode: mod.healthMode || "cors",
        signal: controller.signal,
        cache: "no-store",
      });
      window.clearTimeout(timeoutId);
      if (mod.healthMode === "no-cors" || res.ok) {
        state.moduleHealth.set(mod.id, {
          status: "online",
          detail: "Reachable at " + mod.url,
        });
      } else {
        state.moduleHealth.set(mod.id, {
          status: "offline",
          detail: "HTTP " + res.status + " from " + mod.healthUrl,
        });
      }
    } catch (_) {
      window.clearTimeout(timeoutId);
      state.moduleHealth.set(mod.id, {
        status: "offline",
        detail: "Unreachable: " + mod.url,
      });
    }
    updateStatusUI();
  }

  function clearFrameTimers(entry) {
    if (!entry) return;
    if (entry.hintTimerId) {
      window.clearTimeout(entry.hintTimerId);
      entry.hintTimerId = null;
    }
    if (entry.elapsedTimerId) {
      window.clearInterval(entry.elapsedTimerId);
      entry.elapsedTimerId = null;
    }
  }

  function startLoadingFeedback(mod, entry) {
    clearFrameTimers(entry);
    entry.startedAt = Date.now();
    entry.overlay.hidden = false;
    entry.overlayTitle.textContent = "Loading " + mod.label;
    entry.overlayText.textContent = "Connecting to " + mod.url;
    entry.overlayElapsed.textContent = "0s";
    entry.overlayActions.hidden = true;

    entry.elapsedTimerId = window.setInterval(() => {
      const secs = Math.max(0, Math.floor((Date.now() - entry.startedAt) / 1000));
      entry.overlayElapsed.textContent = secs + "s";
    }, 1000);

    entry.hintTimerId = window.setTimeout(() => {
      entry.overlayTitle.textContent = mod.label + " is taking longer than usual";
      entry.overlayText.textContent = mod.coldStartMessage;
      entry.overlayActions.hidden = false;
    }, mod.coldStartHintMs || 7000);
  }

  function buildSkeletonCanvas() {
    const canvas = document.createElement("div");
    canvas.className = "skeleton-canvas";

    const top = document.createElement("div");
    top.className = "skel skel-topbar";
    canvas.appendChild(top);

    const kpis = document.createElement("div");
    kpis.className = "skel-kpis";
    for (let i = 0; i < 4; i += 1) {
      const k = document.createElement("div");
      k.className = "skel skel-kpi";
      kpis.appendChild(k);
    }
    canvas.appendChild(kpis);

    const table = document.createElement("div");
    table.className = "skel-table";
    const head = document.createElement("div");
    head.className = "skel skel-row is-short";
    table.appendChild(head);
    for (let i = 0; i < 6; i += 1) {
      const r = document.createElement("div");
      r.className = "skel skel-row";
      table.appendChild(r);
    }
    canvas.appendChild(table);
    return canvas;
  }

  function ensureFrameMounted(mod) {
    if (state.mountedFrames.has(mod.id)) {
      return state.mountedFrames.get(mod.id);
    }

    const wrap = document.createElement("div");
    wrap.className = "module-frame-wrap";
    wrap.dataset.moduleId = mod.id;

    const iframe = document.createElement("iframe");
    iframe.className = "module-iframe";
    iframe.title = mod.label;
    iframe.setAttribute("allow", "clipboard-write");
    iframe.setAttribute("referrerpolicy", mod.referrerPolicy || "no-referrer");

    const overlay = document.createElement("div");
    overlay.className = "frame-overlay";
    overlay.appendChild(buildSkeletonCanvas());

    const floatWrap = document.createElement("div");
    floatWrap.className = "overlay-float-wrap";

    const card = document.createElement("div");
    card.className = "overlay-card";

    const head = document.createElement("div");
    head.className = "overlay-head";

    const statusWrap = document.createElement("div");
    statusWrap.className = "overlay-status";

    const pulse = document.createElement("span");
    pulse.className = "overlay-pulse";

    const overlayTitle = document.createElement("h2");
    overlayTitle.className = "overlay-title";

    statusWrap.appendChild(pulse);
    statusWrap.appendChild(overlayTitle);

    const overlayElapsed = document.createElement("span");
    overlayElapsed.className = "overlay-elapsed";
    overlayElapsed.textContent = "0s";

    head.appendChild(statusWrap);
    head.appendChild(overlayElapsed);

    const overlayText = document.createElement("p");
    overlayText.className = "overlay-text";

    const overlayActions = document.createElement("div");
    overlayActions.className = "overlay-actions";
    overlayActions.hidden = true;

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "btn-primary";
    retryBtn.textContent = "Retry Load";
    retryBtn.addEventListener("click", () => reloadModule(mod.id));

    const openLink = document.createElement("a");
    openLink.className = "btn-secondary";
    openLink.href = mod.directUrl || mod.url;
    openLink.target = "_blank";
    openLink.rel = "noopener noreferrer";
    openLink.textContent = "Open Directly";

    overlayActions.appendChild(retryBtn);
    overlayActions.appendChild(openLink);

    card.appendChild(head);
    card.appendChild(overlayText);
    card.appendChild(overlayActions);
    floatWrap.appendChild(card);
    overlay.appendChild(floatWrap);

    wrap.appendChild(iframe);
    wrap.appendChild(overlay);
    els.iframeHost.appendChild(wrap);

    const entry = {
      wrap,
      iframe,
      overlay,
      overlayTitle,
      overlayText,
      overlayElapsed,
      overlayActions,
      hintTimerId: null,
      elapsedTimerId: null,
      startedAt: 0,
    };
    state.mountedFrames.set(mod.id, entry);

    iframe.addEventListener("load", () => {
      clearFrameTimers(entry);
      overlay.hidden = true;
      probeModuleHealth(mod);
    });

    startLoadingFeedback(mod, entry);
    iframe.src = mod.url;
    probeModuleHealth(mod);
    return entry;
  }

  function reloadModule(id) {
    const mod = getModuleById(id);
    if (mod.type !== "iframe") return;
    const entry = state.mountedFrames.get(id);
    if (!entry) {
      ensureFrameMounted(mod);
      return;
    }
    startLoadingFeedback(mod, entry);
    entry.iframe.src = mod.url;
    probeModuleHealth(mod);
  }

  function selectModule(id) {
    const mod = getModuleById(id);
    state.activeId = mod.id;
    els.breadcrumbModule.textContent = mod.label;

    const isIframe = mod.type === "iframe";
    els.refreshBtn.hidden = !isIframe;
    els.openDirectBtn.hidden = !isIframe;
    if (isIframe) {
      els.openDirectBtn.href = mod.directUrl || mod.url;
    }

    state.mountedFrames.forEach((entry, frameId) => {
      entry.wrap.classList.toggle("is-active", isIframe && frameId === mod.id);
    });

    if (isIframe) {
      els.plannedPanel.hidden = true;
      const entry = ensureFrameMounted(mod);
      entry.wrap.classList.add("is-active");
    } else {
      els.plannedPanel.hidden = false;
      els.plannedCategory.textContent = mod.category || "Platform";
      els.plannedIcon.innerHTML = ICONS[mod.icon] || ICONS.settings;
      els.plannedTitle.textContent = mod.label;
      els.plannedDesc.textContent = mod.description;
    }

    renderNav();
    updateStatusUI();
  }

  /* =========================================================
     Command Palette
     ========================================================= */
  function getCommandItems(query) {
    const q = query.trim().toLowerCase();
    const match = (text) => !q || String(text || "").toLowerCase().includes(q);

    const activeItems = cfg.modules
      .filter((m) => m.group === "active")
      .filter((m) => match(m.label) || match(m.shortDesc) || match(m.description))
      .map((m) => ({
        group: "Workspace",
        label: m.label,
        sub: m.shortDesc,
        tag: "Live",
        icon: m.icon,
        run: () => selectModule(m.id),
      }));

    const activeMod = getModuleById(state.activeId);
    const actions = [
      {
        group: "Quick Actions",
        label: els.shell.classList.contains("is-expanded")
          ? "Collapse Sidebar to App Rail"
          : "Expand Sidebar Labels",
        sub: "Toggle navigation width for more table space",
        tag: "Action",
        icon: "action",
        run: () => setSidebarExpanded(!els.shell.classList.contains("is-expanded")),
      },
    ];

    if (activeMod.type === "iframe") {
      actions.push({
        group: "Quick Actions",
        label: "Reload " + activeMod.label,
        sub: "Refresh active workspace panel",
        tag: "Action",
        icon: "reload",
        run: () => reloadModule(activeMod.id),
      });
      actions.push({
        group: "Quick Actions",
        label: "Open " + activeMod.label + " in New Tab",
        sub: activeMod.directUrl || activeMod.url,
        tag: "External",
        icon: "external",
        run: () => window.open(activeMod.directUrl || activeMod.url, "_blank", "noopener,noreferrer"),
      });
    }

    const actionItems = actions.filter((a) => match(a.label) || match(a.sub));

    const roadmapItems = cfg.modules
      .filter((m) => m.group === "planned")
      .filter(
        (m) =>
          match(m.label) ||
          match(m.shortDesc) ||
          match(m.category) ||
          match(m.description)
      )
      .map((m) => ({
        group: "Roadmap",
        label: m.label,
        sub: m.category + " — " + m.shortDesc,
        tag: "Planned",
        icon: m.icon,
        run: () => selectModule(m.id),
      }));

    return activeItems.concat(actionItems, roadmapItems);
  }

  function renderCommandResults(resetIndex) {
    const items = getCommandItems(els.cmdInput.value);
    state.cmdEntries = items;
    if (resetIndex || state.cmdIndex >= items.length) {
      state.cmdIndex = 0;
    }

    els.cmdResults.replaceChildren();
    if (items.length === 0) {
      const empty = document.createElement("div");
      empty.className = "cmd-empty";
      empty.textContent = "No matching modules or actions found.";
      els.cmdResults.appendChild(empty);
      return;
    }

    let lastGroup = "";
    items.forEach((item, idx) => {
      if (item.group !== lastGroup) {
        lastGroup = item.group;
        const g = document.createElement("div");
        g.className = "cmd-group-label";
        g.textContent = lastGroup;
        els.cmdResults.appendChild(g);
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.role = "option";
      btn.dataset.cmdIdx = String(idx);
      btn.className = "cmd-item" + (idx === state.cmdIndex ? " is-selected" : "");
      btn.setAttribute("aria-selected", String(idx === state.cmdIndex));

      const ic = document.createElement("span");
      ic.className = "cmd-item-icon";
      ic.innerHTML = ICONS[item.icon] || ICONS.action;

      const copy = document.createElement("span");
      copy.className = "cmd-item-copy";
      const lbl = document.createElement("div");
      lbl.className = "cmd-item-label";
      lbl.textContent = item.label;
      const sub = document.createElement("div");
      sub.className = "cmd-item-sub";
      sub.textContent = item.sub || "";
      copy.appendChild(lbl);
      copy.appendChild(sub);

      const tag = document.createElement("span");
      tag.className = "cmd-item-tag";
      tag.textContent = item.tag;

      btn.appendChild(ic);
      btn.appendChild(copy);
      btn.appendChild(tag);

      btn.addEventListener("mouseenter", () => {
        state.cmdIndex = idx;
        updateCommandSelection();
      });

      btn.addEventListener("click", () => {
        closeCommandPalette();
        item.run();
      });

      els.cmdResults.appendChild(btn);
    });
  }

  function updateCommandSelection() {
    const buttons = els.cmdResults.querySelectorAll(".cmd-item");
    buttons.forEach((btn, idx) => {
      const selected = idx === state.cmdIndex;
      btn.classList.toggle("is-selected", selected);
      btn.setAttribute("aria-selected", String(selected));
      if (selected) {
        btn.scrollIntoView({ block: "nearest" });
      }
    });
  }

  function openCommandPalette() {
    closeAllPopovers();
    els.cmdBackdrop.hidden = false;
    els.cmdInput.value = "";
    renderCommandResults(true);
    window.setTimeout(() => els.cmdInput.focus(), 10);
  }

  function closeCommandPalette() {
    els.cmdBackdrop.hidden = true;
  }

  function wireEvents() {
    bindTooltip(els.brandHomeBtn);
    bindTooltip(els.railModulesBtn);
    bindTooltip(els.sidebarToggle);

    els.brandHomeBtn.addEventListener("click", () => {
      selectModule(cfg.defaultModuleId || "data-discovery");
      setMobileMenu(false);
    });

    els.sidebarToggle.addEventListener("click", () => {
      setSidebarExpanded(!els.shell.classList.contains("is-expanded"));
    });

    els.railModulesBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      hideTooltip();
      closeStatusPopover();
      const willOpen = els.modulesPopover.hidden;
      els.modulesPopover.hidden = !willOpen;
      els.railModulesBtn.setAttribute("aria-expanded", String(willOpen));
    });

    els.modulesPopoverClose.addEventListener("click", closeModulesPopover);
    els.modulesPopover.addEventListener("click", (e) => e.stopPropagation());

    els.roadmapToggle.addEventListener("click", () => {
      const willOpen = els.roadmapList.hidden;
      els.roadmapList.hidden = !willOpen;
      els.roadmapToggle.setAttribute("aria-expanded", String(willOpen));
    });

    els.mobileMenuBtn.addEventListener("click", () => setMobileMenu(true));
    els.mobileBackdrop.addEventListener("click", () => setMobileMenu(false));

    els.statusPillBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeModulesPopover();
      const willOpen = els.statusPopover.hidden;
      els.statusPopover.hidden = !willOpen;
      els.statusPillBtn.setAttribute("aria-expanded", String(willOpen));
    });

    els.statusPopover.addEventListener("click", (e) => e.stopPropagation());

    els.statusRecheckBtn.addEventListener("click", () => {
      cfg.modules
        .filter((m) => m.type === "iframe" && state.mountedFrames.has(m.id))
        .forEach((m) => probeModuleHealth(m));
    });

    els.refreshBtn.addEventListener("click", () => reloadModule(state.activeId));

    els.plannedBackBtn.addEventListener("click", () => selectModule("data-discovery"));
    els.plannedWbBtn.addEventListener("click", () => selectModule("query-workbench"));

    els.cmdTrigger.addEventListener("click", openCommandPalette);
    els.cmdBackdrop.addEventListener("click", (e) => {
      if (e.target === els.cmdBackdrop) closeCommandPalette();
    });

    els.cmdInput.addEventListener("input", () => renderCommandResults(true));
    els.cmdInput.addEventListener("keydown", (e) => {
      const count = state.cmdEntries.length;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (count > 0) {
          state.cmdIndex = (state.cmdIndex + 1) % count;
          updateCommandSelection();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (count > 0) {
          state.cmdIndex = (state.cmdIndex - 1 + count) % count;
          updateCommandSelection();
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        const chosen = state.cmdEntries[state.cmdIndex];
        if (chosen) {
          closeCommandPalette();
          chosen.run();
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeCommandPalette();
      }
    });

    document.addEventListener("click", () => closeAllPopovers());

    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (els.cmdBackdrop.hidden) openCommandPalette();
        else closeCommandPalette();
      } else if (e.key === "Escape") {
        if (!els.cmdBackdrop.hidden) closeCommandPalette();
        else {
          closeAllPopovers();
          setMobileMenu(false);
        }
      }
    });

    window.addEventListener("resize", () => {
      hideTooltip();
      if (window.innerWidth <= 768) closeModulesPopover();
    });
  }

  // Boot: defaults to compact 64px App Rail unless user explicitly expanded earlier
  applyBrand();
  cfg.modules
    .filter((m) => m.type === "iframe")
    .forEach((m) =>
      state.moduleHealth.set(m.id, { status: "idle", detail: "Loads when opened" })
    );

  setSidebarExpanded(safeStorageGet(STORAGE_KEY_EXPANDED) === "1");
  wireEvents();
  selectModule(state.activeId);
})();