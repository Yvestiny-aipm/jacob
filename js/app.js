import {
  APP_NAME,
  DISCLAIMER_TEXT,
  NAV_ITEMS,
  ROUTES,
  SAFETY_LINES,
  TIMER_PACE_NOTE
} from "./config.js";
import {
  clearState,
  exportState,
  importStateFromPayload,
  loadState,
  saveState
} from "./storage.js";
import { RELAX_SEC, SQUEEZE_SEC, TrainingTimer } from "./timer.js";

const appMain = document.querySelector("#app-main");
const bottomNav = document.querySelector("#bottom-nav");
const globalDisclaimer = document.querySelector("#global-disclaimer");
const appHeader = document.querySelector("#app-header");
const appHeaderTitle = document.querySelector("#app-header-title");
const appHeaderBack = document.querySelector("#app-header-back");
const appHeaderSpacer = document.querySelector("#app-header-spacer");
const globalFooter = document.querySelector("#global-footer");

const timer = new TrainingTimer();
let state = loadState();
let clearArmed = false;
let trainStatusMessage = "尚未开始";
let trainSummaryView = false;
let trainRecordedView = false;
let trainSummaryData = null;
let completedSessionHandled = false;
let settingsImportStatusMessage = "";
let calendarViewDate = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let appHeaderBackHandler = null;
let contentCleanupHandlers = [];
let lastPhaseForCue = null;
let phaseCueTimerId = 0;
let dateWatcherIntervalId = 0;
let dateWatcherMidnightTimeoutId = 0;
let lastKnownDateKey = localDateKey();

const SHOW_SUMMARY_DISCLAIMER = false;
const DATE_WATCH_INTERVAL_MS = 30000;
const MIDNIGHT_BUFFER_MS = 1200;

function syncViewportLayoutVars() {
  const footerHeight = globalFooter?.getBoundingClientRect().height || 0;
  const headerVisible = appHeader && !appHeader.classList.contains("hidden");
  const headerHeight = headerVisible ? appHeader.getBoundingClientRect().height : 0;
  document.documentElement.style.setProperty("--bottom-bar-h", `${footerHeight}px`);
  document.documentElement.style.setProperty("--app-header-h", `${headerHeight}px`);
}

globalDisclaimer.textContent = DISCLAIMER_TEXT;

const CONTENT_DATA = window.JACOB_CONTENT || null;
const CONTENT_ORDER = CONTENT_DATA?.groups?.flatMap((group) => group.pageIds || []) || [];
const CONTENT_BY_ID = new Map((CONTENT_DATA?.pages || []).map((page) => [page.id, page]));
const SITE_PAGES = CONTENT_DATA?.sitePages || [];
const SITE_BY_ROUTE = new Map(SITE_PAGES.map((page) => [page.route, page]));
const SITE_HOME_ROUTE = SITE_BY_ROUTE.has("site/home") ? "site/home" : "";
const BLOG_SIDEBAR = CONTENT_DATA?.blogSidebar || null;
const CONTENT_GROUP_BY_ID = new Map();
if (CONTENT_DATA?.groups) {
  CONTENT_DATA.groups.forEach((group) => {
    (group.pageIds || []).forEach((id) => {
      CONTENT_GROUP_BY_ID.set(id, group);
    });
  });
}
let contentExpanded = {};
let contentSpyHandler = null;
let contentScrollSaveHandler = null;
let lastRenderRoute = "";

const CONTENT_ICONS = {
  menu: '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/></svg>'
};

function icon(name) {
  return `<span class="icon">${CONTENT_ICONS[name] || ""}</span>`;
}

function localDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function ensureTrainingByDay() {
  if (!state.trainingByDay || typeof state.trainingByDay !== "object" || Array.isArray(state.trainingByDay)) {
    state.trainingByDay = {};
  }
  return state.trainingByDay;
}

function formatDurationCN(totalSec) {
  const safeSec = Math.max(0, Number(totalSec) || 0);
  const minutes = Math.floor(safeSec / 60);
  const seconds = safeSec % 60;
  if (minutes <= 0) return `${seconds} 秒`;
  return `${minutes} 分 ${seconds} 秒`;
}

function isSameMonth(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

function escapeHTML(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatElapsedMs(elapsedMs) {
  const safeMs = Math.max(0, Number(elapsedMs) || 0);
  const totalSeconds = Math.floor(safeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function hasConsent() {
  return Boolean(state.consentAcceptedAt);
}

function parseHashRoute() {
  const hash = location.hash.replace(/^#/, "");
  if (!hash) return ROUTES.HOME;
  return hash.startsWith("/") ? hash : `/${hash}`;
}

function setRoute(route) {
  if (parseHashRoute() === route) return;
  location.hash = `#${route}`;
}

function getContentChapterId(route) {
  const direct = route.match(/^\/content\/(.+)$/);
  if (direct) return decodeURIComponent(direct[1]);
  if (route === ROUTES.CONTENT) return SITE_HOME_ROUTE || CONTENT_ORDER[0] || "";
  return "";
}

function navTargetForRoute(route) {
  if (route === ROUTES.TRAIN) return ROUTES.HOME;
  if (route.startsWith("/content")) return ROUTES.CONTENT;
  return route;
}

function navIcon(route) {
  if (route === ROUTES.HOME) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5"/><path d="M6.5 10.5V20h11V10.5"/><path d="M10 20v-5h4v5"/></svg>';
  }
  if (route === ROUTES.CALENDAR) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M8 3.5v3M16 3.5v3M4 9h16"/><circle cx="12" cy="15" r="1.5"/></svg>';
  }
  if (route === ROUTES.CONTENT) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4.5" width="7.5" height="15" rx="1.8"/><rect x="12.5" y="4.5" width="7.5" height="15" rx="1.8"/><path d="M8 8h.01M15.8 8h.01"/></svg>';
  }
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 3.8v2.2M12 18v2.2M20.2 12H18M6 12H3.8M17.7 6.3l-1.6 1.6M7.9 16.1l-1.6 1.6M6.3 6.3l1.6 1.6M16.1 16.1l1.6 1.6"/></svg>';
}

function renderNav(route) {
  const active = navTargetForRoute(route);
  bottomNav.innerHTML = NAV_ITEMS.map((item) => {
    const selected = active === item.route;
    return `<button type="button" data-route="${item.route}" class="nav-btn${selected ? " is-active" : ""}" aria-current="${selected ? "page" : "false"}"><span class="nav-icon">${navIcon(item.route)}</span><span class="nav-label">${item.label}</span></button>`;
  }).join("");

  bottomNav.querySelectorAll(".nav-btn").forEach((button) => {
    button.addEventListener("click", () => {
      const routeTo = button.getAttribute("data-route");
      setRoute(routeTo);
    });
  });
}

function saveAndRender(nextRoute) {
  saveState(state);
  if (nextRoute) {
    setRoute(nextRoute);
  } else {
    render();
  }
}

function clearAppHeader() {
  if (appHeaderBackHandler) {
    appHeaderBack?.removeEventListener("click", appHeaderBackHandler);
    appHeaderBackHandler = null;
  }
  appHeader?.classList.add("hidden");
  appHeaderTitle.textContent = "";
  appHeaderBack?.classList.add("hidden");
  appHeaderSpacer?.classList.add("hidden");
  syncViewportLayoutVars();
}

function renderAppHeader({ title, onBack, backText = "返回" }) {
  if (appHeaderBackHandler) {
    appHeaderBack?.removeEventListener("click", appHeaderBackHandler);
    appHeaderBackHandler = null;
  }
  appHeader?.classList.remove("hidden");
  appHeaderTitle.textContent = title;
  syncViewportLayoutVars();

  if (onBack) {
    appHeaderBack.textContent = backText;
    appHeaderBack?.classList.remove("hidden");
    appHeaderSpacer?.classList.remove("hidden");
    appHeaderBackHandler = onBack;
    appHeaderBack?.addEventListener("click", appHeaderBackHandler);
    return;
  }

  appHeaderBack?.classList.add("hidden");
  appHeaderSpacer?.classList.add("hidden");
  syncViewportLayoutVars();
}

function cleanupContentMode() {
  contentCleanupHandlers.forEach((fn) => {
    try {
      fn();
    } catch (_error) {
      // Ignore cleanup failures.
    }
  });
  contentCleanupHandlers = [];
  if (contentSpyHandler) {
    appMain.removeEventListener("scroll", contentSpyHandler);
    contentSpyHandler = null;
  }
  if (contentScrollSaveHandler) {
    appMain.removeEventListener("scroll", contentScrollSaveHandler);
    contentScrollSaveHandler = null;
  }
}

function setDocMode(enabled) {
  document.body.classList.toggle("doc-mode", enabled);
  if (!enabled) {
    document.body.classList.remove("drawer-open");
  }
  if (!enabled) {
    globalDisclaimer.hidden = false;
  } else {
    globalDisclaimer.hidden = !(CONTENT_DATA?.showDisclaimer);
  }
}

function renderConsentPage() {
  appMain.innerHTML = `
    <section class="panel consent-panel">
      <h1>${APP_NAME}</h1>
      <div class="notice-stack">
        ${SAFETY_LINES.map((line) => `<div class="notice"><p>${line}</p></div>`).join("")}
      </div>
      <label class="check-row">
        <input id="consent-check" type="checkbox">
        <span class="check" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6 12.5 4 4L18 8.5" /></svg></span>
        <span>已阅读以上内容</span>
      </label>
      <button id="accept-consent" class="btn btn-primary" disabled>进入</button>
    </section>
  `;
  const check = document.querySelector("#consent-check");
  const button = document.querySelector("#accept-consent");
  check?.addEventListener("change", () => {
    button.disabled = !check.checked;
  });
  button.addEventListener("click", () => {
    if (!check?.checked) return;
    state.consentAcceptedAt = new Date().toISOString();
    saveAndRender(ROUTES.HOME);
  });
}

function renderHomePage() {
  const today = localDateKey();
  const done = Boolean(state.checkins[today]);
  const statusClass = done ? "status-block done" : "status-block";
  const continueLink = state.reading.lastChapterId
    ? `<button id="continue-read" class="btn btn-secondary">继续阅读</button>`
    : "";
  appMain.innerHTML = `
    <section class="panel">
      <h1>今日</h1>
      <div class="${statusClass}">
        <p class="status-text">${done ? "今日已练" : "今日未练"}</p>
        <span class="status-badge" aria-hidden="true">${done ? "✓" : "○"}</span>
      </div>
      <div class="stack home-actions">
        <button id="go-train" class="btn btn-primary">开始训练</button>
        <button id="go-content" class="btn btn-secondary">阅读内容</button>
        ${continueLink}
        <button id="home-checkin" class="btn btn-success">今天练了</button>
      </div>
    </section>
  `;
  document.querySelector("#go-train")?.addEventListener("click", () => setRoute(ROUTES.TRAIN));
  document.querySelector("#go-content")?.addEventListener("click", () => {
    const chapterId = state.reading.lastChapterId || CONTENT_ORDER[0] || "";
    if (!chapterId) return;
    setRoute(`/content/${encodeURIComponent(chapterId)}`);
  });
  document.querySelector("#continue-read")?.addEventListener("click", () => {
    const chapterId = state.reading.lastChapterId || CONTENT_ORDER[0] || "";
    if (!chapterId) return;
    setRoute(`/content/${encodeURIComponent(chapterId)}`);
  });
  document.querySelector("#home-checkin")?.addEventListener("click", () => {
    checkInToday();
    render();
  });
}

function renderTrainPage() {
  renderAppHeader({
    title: "训练",
    onBack: () => setRoute(ROUTES.HOME)
  });

  appMain.innerHTML = `
    <section class="panel timer-panel" id="timer-panel">
      <p id="train-pace-top" class="muted">${TIMER_PACE_NOTE}</p>
      <div class="train-phase-box">
        <p id="train-phase-label" class="train-phase-label">提肛</p>
        <p id="train-phase-remaining" class="train-phase-remaining">5</p>
        <p class="train-phase-unit">秒</p>
        <p id="train-full-sets" class="train-full-sets">已完成 0 组</p>
      </div>
      <div class="timer-ring" aria-hidden="true">
        <div class="timer-ring-track"></div>
        <div class="timer-ring-progress"></div>
        <div class="timer-value"><span id="timer-elapsed">00:00</span></div>
      </div>
      <div class="timer-buttons">
        <button id="start-train" class="btn btn-primary">开始</button>
        <button id="pause-train" class="btn btn-primary hidden">暂停</button>
        <button id="resume-train" class="btn btn-primary hidden">继续</button>
        <button id="finish-train" class="btn btn-secondary hidden">结束</button>
      </div>
      <section id="train-summary" class="train-summary hidden" aria-live="polite">
        <h2>训练总结</h2>
        <p id="summary-total-sec">这次实际训练了 0 秒</p>
        <p id="summary-full-sets">完成了 0 组</p>
        <p id="summary-squeeze-sec">一共提肛了 0 秒</p>
        <p id="summary-today-total">今天累计 0 秒</p>
        <p id="summary-partial-phase" class="hidden"></p>
        <p id="summary-disclaimer" class="muted${SHOW_SUMMARY_DISCLAIMER ? "" : " hidden"}">${DISCLAIMER_TEXT}</p>
        <div class="timer-buttons">
          <button id="summary-checkin" class="btn btn-primary">完成并记一次</button>
          <button id="summary-dismiss" class="btn btn-secondary">不记录</button>
        </div>
      </section>
      <section id="recorded-done" class="done-block gentle hidden" aria-live="polite">
        <div class="done-visual" aria-hidden="true">
          <div class="done-bg-circle"></div>
          <div class="done-mark done-mark-large">
            <svg viewBox="0 0 24 24"><path d="m5.5 12.5 4.5 4.5 8.5-9"/></svg>
          </div>
        </div>
        <h2>今日已练</h2>
      </section>
      <div class="recorded-bottom-stack">
        <div class="timer-buttons timer-buttons-single recorded-finish-wrap">
          <button id="done-finish" class="btn btn-primary hidden">完成</button>
        </div>
        <p id="train-pace-recorded" class="muted hidden">${TIMER_PACE_NOTE}</p>
      </div>
      <p id="train-status-text" class="done-state" aria-live="polite"></p>
    </section>
  `;
  attachTimerButtons();
  syncViewportLayoutVars();
  paintTimer(timer.getSnapshot());
}

function renderCalendarPage() {
  const monthDate = new Date(calendarViewDate.getFullYear(), calendarViewDate.getMonth(), 1);
  const monthStartWeekday = monthDate.getDay();
  const monthDays = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0).getDate();
  const leadingDays = monthStartWeekday;
  const totalCells = Math.ceil((leadingDays + monthDays) / 7) * 7;
  const todayKey = localDateKey();
  const todayCheckedIn = Boolean(state.checkins[todayKey]);
  const cells = [];

  for (let idx = 0; idx < totalCells; idx += 1) {
    const dayNum = idx - leadingDays + 1;
    if (dayNum < 1 || dayNum > monthDays) {
      cells.push('<li class="cal-cell mute"><span class="cal-num"></span></li>');
      continue;
    }
    const date = new Date(monthDate.getFullYear(), monthDate.getMonth(), dayNum);
    const key = localDateKey(date);
    const isDone = Boolean(state.checkins[key]);
    const isToday = key === todayKey;
    cells.push(`
      <li class="cal-cell${isToday ? " today" : ""}">
        <span class="cal-num">${dayNum}</span>
        ${isDone ? '<span class="cal-dot" aria-label="已练"></span>' : '<span class="cal-dot hidden-dot" aria-hidden="true"></span>'}
      </li>
    `);
  }

  const monthLabel = `${monthDate.getFullYear()}年${monthDate.getMonth() + 1}月`;
  appMain.innerHTML = `
    <section class="panel">
      <h1>打卡</h1>
      <div class="cal-nav">
        <button id="cal-prev" class="btn btn-ghost" type="button">上月</button>
        <h2>${monthLabel}</h2>
        <button id="cal-next" class="btn btn-ghost" type="button">下月</button>
      </div>
      <div class="cal-week"><span>日</span><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span></div>
      <ul class="cal-grid">${cells.join("")}</ul>
      <div class="stack calendar-checkin-wrap">
        <button id="calendar-checkin" class="btn btn-success${todayCheckedIn ? " calendar-checkin-done" : ""}" type="button"${todayCheckedIn ? " disabled" : ""}>${todayCheckedIn ? '<span class="done-mark calendar-checkin-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5.5 12.5 4.5 4.5 8.5-9"/></svg></span><span>今日已练</span>' : "今天练了"}</button>
      </div>
    </section>
  `;
  document.querySelector("#cal-prev")?.addEventListener("click", () => {
    calendarViewDate = new Date(monthDate.getFullYear(), monthDate.getMonth() - 1, 1);
    render();
  });
  document.querySelector("#cal-next")?.addEventListener("click", () => {
    calendarViewDate = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 1);
    render();
  });
  document.querySelector("#calendar-checkin")?.addEventListener("click", () => {
    checkInToday();
    render();
  });
}

function buildMenuHTML(currentId) {
  if (!CONTENT_DATA) return "";
  let html = '<ul class="menu">';
  CONTENT_DATA.groups.forEach((group) => {
    if (!group.title) {
      group.pageIds.forEach((id) => {
        const page = CONTENT_BY_ID.get(id);
        if (!page) return;
        html += `<li><a class="menu-link${id === currentId ? " active" : ""}" href="#/content/${encodeURIComponent(id)}" data-page="${id}">${escapeHTML(page.title)}</a></li>`;
      });
      return;
    }

    const open = Boolean(contentExpanded[group.id]);
    const inGroup = currentId && CONTENT_GROUP_BY_ID.get(currentId)?.id === group.id;
    html += `<li class="${open ? "" : "collapsed"}" data-group="${group.id}"><div class="menu-row">`;
    html += `<span class="menu-link${inGroup ? " group-on" : ""}" role="button" tabindex="0" aria-expanded="${open ? "true" : "false"}" data-group-toggle="${group.id}">${escapeHTML(group.title)}</span>`;
    html += `<button class="caret" data-caret="${group.id}" aria-label="展开或收起${escapeHTML(group.title)}" aria-expanded="${open ? "true" : "false"}">${icon("chev")}</button>`;
    html += '</div><ul class="menu">';
    group.pageIds.forEach((id) => {
      const page = CONTENT_BY_ID.get(id);
      if (!page) return;
      html += `<li><a class="menu-link${id === currentId ? " active" : ""}" href="#/content/${encodeURIComponent(id)}" data-page="${id}">${escapeHTML(page.title)}</a></li>`;
    });
    html += "</ul></li>";
  });
  html += "</ul>";
  return html;
}

function buildTocLinks(article) {
  const headings = article.querySelectorAll("h2,h3");
  let html = "";
  headings.forEach((heading) => {
    if (!heading.id) return;
    const klass = heading.tagName.toLowerCase() === "h3" ? "l3" : "l2";
    html += `<a href="javascript:void 0" data-to="${heading.id}" class="${klass}">${escapeHTML(heading.textContent || "")}</a>`;
  });
  return html;
}

function ensureHeadingIds(article) {
  const headings = article.querySelectorAll("h2,h3");
  let index = 0;
  headings.forEach((heading) => {
    if (heading.id) return;
    index += 1;
    heading.id = `sec-${index}`;
  });
}

function applySiteHomeLayout(article) {
  if (!article) return;
  const body = article.querySelector(".body");
  const title = article.querySelector("h1");
  if (!body || !title) return;

  article.classList.add("site-home-doc");

  const firstParagraph = body.querySelector("p");
  const ctaParagraph = firstParagraph?.nextElementSibling?.matches("p") ? firstParagraph.nextElementSibling : null;
  const ctaLink = ctaParagraph?.querySelector('a[href="#/content/p01"]') || ctaParagraph?.querySelector("a");

  const hero = document.createElement("section");
  hero.className = "site-home-hero";
  hero.append(title);
  const heroCopy = document.createElement("section");
  heroCopy.className = "site-home-hero-copy";
  if (firstParagraph) firstParagraph.classList.add("site-home-subtitle");
  if (ctaLink) ctaLink.classList.add("site-home-cta");
  if (firstParagraph) heroCopy.append(firstParagraph);
  if (ctaLink) heroCopy.append(ctaLink);

  const cardsWrap = document.createElement("section");
  cardsWrap.className = "site-home-cards";
  const toneClasses = ["is-green", "is-yellow", "is-purple"];
  const headings = [...body.querySelectorAll("h2")].slice(0, 3);
  headings.forEach((heading, idx) => {
    const desc = heading.nextElementSibling?.matches("p") ? heading.nextElementSibling : null;
    const card = document.createElement("article");
    card.className = `site-home-card ${toneClasses[idx] || ""}`.trim();
    card.append(heading);
    if (desc) card.append(desc);
    cardsWrap.append(card);
  });

  body.innerHTML = "";
  body.append(heroCopy);
  body.append(cardsWrap);
  article.insertBefore(hero, body);
}

function applyAuthorAvatarLayout(article) {
  if (!article) return;
  const body = article.querySelector(".body");
  if (!body) return;
  const avatars = [...body.querySelectorAll("img.avatar-photo")];
  avatars.forEach((avatar) => {
    const avatarPara = avatar.closest("p");
    if (!avatarPara) return;
    const namePara = avatarPara.nextElementSibling;
    const bioPara = namePara?.nextElementSibling;
    if (!namePara?.matches("p")) return;
    if (!bioPara?.matches("p")) return;
    const card = document.createElement("div");
    card.className = "avatar-inline";
    const meta = document.createElement("div");
    meta.className = "avatar-meta";
    body.insertBefore(card, avatarPara);
    card.append(avatarPara);
    meta.append(namePara);
    meta.append(bioPara);
    card.append(meta);
  });
}

function buildBlogSidebarHTML(page, chapterId) {
  if (!BLOG_SIDEBAR || !Array.isArray(BLOG_SIDEBAR.items) || !BLOG_SIDEBAR.items.length) return "";
  const activeLabel = page?.activeBlogSidebarItem || "";
  const fallbackRoute = `#/content/${chapterId}`;
  const links = BLOG_SIDEBAR.items.map((item) => {
    const href = item.route || "#";
    const isActive = (activeLabel && item.text === activeLabel) || (!activeLabel && href === fallbackRoute);
    return `<a class="menu-link${isActive ? " active" : ""}" href="${escapeHTML(href)}"${isActive ? ' aria-current="page"' : ""}>${escapeHTML(item.text || "")}</a>`;
  }).join("");
  return `
    <nav aria-label="${escapeHTML(BLOG_SIDEBAR.ariaLabel || "最近博文导航")}" class="blog-sidebar">
      <p class="blog-sidebar-title">${escapeHTML(BLOG_SIDEBAR.title || "Recent posts")}</p>
      <div class="blog-sidebar-links">${links}</div>
    </nav>
  `;
}

function routeFromChromeUrl(rawUrl) {
  if (!rawUrl) return "#/content";
  if (rawUrl.startsWith("#/")) return rawUrl;
  if (rawUrl.includes("/docs")) {
    if (CONTENT_BY_ID.has("p01")) return "#/content/p01";
    const first = CONTENT_ORDER[0];
    return first ? `#/content/${encodeURIComponent(first)}` : "#/content";
  }
  if (rawUrl.includes("/blog")) return "#/content/site/blog";
  return "#/content/site/home";
}

function buildChromeAnnouncement(pageEntry) {
  const raw = pageEntry?.announcement || CONTENT_DATA?.chrome?.announcement || "";
  if (!raw) return "";
  return `<div class="content-announcement">${escapeHTML(raw)}</div>`;
}

function resolveChromeNavbar() {
  const items = CONTENT_DATA?.chrome?.navbarItems || [];
  const brandItem = items.find((item) => item.role === "brand") || null;
  const leftItems = items.filter((item) => item.position === "navbar-left" && item.role !== "brand");
  const rightItems = items.filter((item) => item.position === "navbar-right" && item.url);
  const toLinkHTML = (item) => {
    const text = escapeHTML(item.text || "");
    if (item.internal) {
      return `<a class="menu-link" href="${routeFromChromeUrl(item.url || "")}">${text}</a>`;
    }
    if (!item.url) {
      return `<a class="menu-link">${text}</a>`;
    }
    return `<a class="menu-link" href="${escapeHTML(item.url)}" target="_blank" rel="noopener">${text}</a>`;
  };
  return {
    brandText: brandItem?.text || CONTENT_DATA?.chrome?.navbarText?.split("\n")?.[0] || CONTENT_DATA?.appName || APP_NAME,
    leftLinksHTML: leftItems.map(toLinkHTML).join(""),
    rightLinksHTML: rightItems.map(toLinkHTML).join(""),
    hasRightLinks: rightItems.length > 0,
    drawerLinksHTML: [brandItem, ...leftItems].filter(Boolean).map(toLinkHTML).join("")
  };
}

function resolveContentEntry(contentKey) {
  if (CONTENT_BY_ID.has(contentKey)) {
    return { kind: "doc", key: contentKey, page: CONTENT_BY_ID.get(contentKey) };
  }
  if (SITE_BY_ROUTE.has(contentKey)) {
    return { kind: "site", key: contentKey, page: SITE_BY_ROUTE.get(contentKey) };
  }
  return null;
}

function renderContentPage(contentKey, options = {}) {
  const { autoExpandCurrentGroup = false } = options;
  if (!CONTENT_DATA) throw new Error("内容数据缺失");
  const entry = resolveContentEntry(contentKey);
  if (!entry) throw new Error("章节不存在");
  const { kind, page } = entry;
  const chapterId = kind === "doc" ? page.id : page.route;
  const isDoc = kind === "doc";
  const group = isDoc ? CONTENT_GROUP_BY_ID.get(chapterId) || null : null;
  if (autoExpandCurrentGroup && group && group.title) contentExpanded[group.id] = true;

  if (isDoc) {
    state.reading.lastChapterId = chapterId;
    saveState(state);
  }

  const index = isDoc ? CONTENT_ORDER.indexOf(chapterId) : -1;
  const prev = isDoc && index > 0 ? CONTENT_BY_ID.get(CONTENT_ORDER[index - 1]) : null;
  const next = isDoc && index >= 0 && index < CONTENT_ORDER.length - 1 ? CONTENT_BY_ID.get(CONTENT_ORDER[index + 1]) : null;
  const announcementHTML = buildChromeAnnouncement(page);
  const announcementSourceHTML = announcementHTML
    ? announcementHTML.replace("content-announcement", "content-announcement content-announcement-source")
    : "";
  const chromeNav = resolveChromeNavbar();
  const footerText = page.footer || CONTENT_DATA?.chrome?.footer || "";
  const showSiteBlogSidebar = !isDoc && page.showBlogSidebar && BLOG_SIDEBAR;
  const blogSidebarHTML = showSiteBlogSidebar ? buildBlogSidebarHTML(page, chapterId) : "";

  const shell = `
    <section class="doc-shell${announcementHTML ? " has-announcement" : ""}">
      <span class="app-name-sr">${escapeHTML(APP_NAME)}</span>
      ${announcementHTML || ""}
      <header class="navbar">
        <button class="menu-btn" id="menuBtn" aria-label="打开目录">${icon("menu")}</button>
        <a class="home-back" href="#/home">← 训练</a>
        <a class="brand-wrap" href="#/content/site/home">
          <img class="brand-logo" src="assets/original/site/logo.svg" alt="阴茎锻炼手册" width="24" height="24" loading="lazy">
          <span class="brand">${escapeHTML(chromeNav.brandText)}</span>
        </a>
        <nav class="links links-left">
          ${chromeNav.leftLinksHTML}
        </nav>
        ${chromeNav.hasRightLinks ? `<nav class="links links-right">${chromeNav.rightLinksHTML}</nav>` : ""}
      </header>
      <div class="layout${isDoc ? "" : " site-layout"}${showSiteBlogSidebar ? " has-blog-sidebar" : ""}">
        <aside id="sidebar" aria-label="内容目录" class="${isDoc ? "" : "hidden"}"></aside>
        <aside id="siteBlogSidebar" aria-label="最近博文导航" class="blog-sidebar-wrap${showSiteBlogSidebar ? "" : " hidden"}">${blogSidebarHTML}</aside>
        <main id="main"></main>
      </div>
      <div id="scrim"></div>
      <aside id="drawer" aria-label="内容目录（手机）">
        <div class="drawer-head">
          <a class="home-back" href="#/home">← 训练</a>
          <button id="closeBtn" aria-label="关闭目录">${icon("close")}</button>
        </div>
        <div class="drawer-links">
          ${chromeNav.drawerLinksHTML}
        </div>
        <div id="drawerBlogSidebar" class="drawer-blog-sidebar${showSiteBlogSidebar ? "" : " hidden"}">
          ${blogSidebarHTML}
        </div>
        <div class="menu-wrap" id="drawerMenu"></div>
      </aside>
    </section>
  `;

  appMain.innerHTML = shell;
  const sidebar = appMain.querySelector("#sidebar");
  const drawerMenu = appMain.querySelector("#drawerMenu");
  const main = appMain.querySelector("#main");

  if (!sidebar || !drawerMenu || !main) throw new Error("内容布局渲染失败");
  const menuHTML = buildMenuHTML(isDoc ? chapterId : "");
  sidebar.innerHTML = isDoc ? menuHTML : "";
  drawerMenu.innerHTML = menuHTML;

  const groupCrumb = group?.title
    ? `<span class="sep">${icon("chev")}</span><a href="#/content/${encodeURIComponent(group.pageIds[0])}">${escapeHTML(group.title)}</a>`
    : "";
  const safetyHTML = CONTENT_DATA.showSafetyLines
    ? `<ul class="safety">${(CONTENT_DATA.safetyLines || SAFETY_LINES).map((line) => `<li>${escapeHTML(line)}</li>`).join("")}</ul>`
    : "";
  let pagerHTML = "";
  let sitePagerBodyHTML = "";
  if (isDoc) {
    pagerHTML = `<nav class="pager" aria-label="翻页">${
      prev
        ? `<a class="prev newer" href="#/content/${encodeURIComponent(prev.id)}" data-pager="prev"><span class="lab">上一页</span><span class="t">« ${escapeHTML(prev.title)}</span></a>`
        : ""
    }${
      next
        ? `<a class="next older" href="#/content/${encodeURIComponent(next.id)}" data-pager="next"><span class="lab">下一页</span><span class="t">${escapeHTML(next.title)} »</span></a>`
        : ""
    }</nav>`;
  } else if (Array.isArray(page.pager) && page.pager.length) {
    const pagerBySide = new Map(page.pager.map((item) => [item.side, item]));
    const newer = pagerBySide.get("newer");
    const older = pagerBySide.get("older");
    sitePagerBodyHTML = `<nav class="pagination-nav" aria-label="博文分页导航">${
      newer
        ? `<p class="pagination-nav__item pagination-nav__item--prev"><a class="pagination-nav__link" href="${escapeHTML(newer.href || "#")}" data-pager="newer"><span class="pagination-nav__sublabel">${escapeHTML(newer.label)}</span><span class="pagination-nav__label">${escapeHTML(newer.title)}</span></a></p>`
        : ""
    }${
      older
        ? `<p class="pagination-nav__item pagination-nav__item--next"><a class="pagination-nav__link" href="${escapeHTML(older.href || "#")}" data-pager="older"><span class="pagination-nav__sublabel">${escapeHTML(older.label)}</span><span class="pagination-nav__label">${escapeHTML(older.title)}</span></a></p>`
        : ""
    }</nav>`;
  }
  const displayH1 = page.h1 || (isDoc ? page.title : "");
  main.innerHTML = `
    <article class="doc ${isDoc ? "" : "site-doc"}" data-page-id="${chapterId}">
      ${isDoc ? `<nav class="crumbs" aria-label="位置">
        <a href="#/content/site/home" aria-label="回到首页">${icon("home")}</a>
        ${groupCrumb}
        <span class="sep">${icon("chev")}</span>
        <span class="cur">${escapeHTML(page.title)}</span>
      </nav>` : ""}
      ${isDoc ? `<details class="toc-m">
        <summary>本页总览${icon("chev")}</summary>
        <nav></nav>
      </details>` : ""}
      ${announcementSourceHTML}
      ${displayH1 ? `<h1>${escapeHTML(displayH1)}</h1>` : ""}
      ${safetyHTML}
      <div class="body">${page.html}${sitePagerBodyHTML}</div>
      ${isDoc ? pagerHTML : ""}
      ${footerText ? `<p class="doc-page-footer">${escapeHTML(footerText)}</p>` : ""}
      <div class="doc-source" hidden></div>
      ${isDoc ? "" : pagerHTML}
    </article>
    ${isDoc ? '<nav class="toc" aria-label="本页目录"></nav>' : ""}
  `;

  const article = main.querySelector("article.doc");
  const toc = main.querySelector(".toc");
  const tocMobile = main.querySelector(".toc-m nav");
  const tocBlock = main.querySelector(".toc");
  const tocMobileDetails = main.querySelector(".toc-m");
  if (!isDoc && chapterId === "site/home") {
    applySiteHomeLayout(article);
  }
  if (!isDoc) applyAuthorAvatarLayout(article);
  if (isDoc && article && toc && tocMobile && tocBlock && tocMobileDetails) {
    ensureHeadingIds(article);
    const tocLinks = buildTocLinks(article);
    toc.innerHTML = tocLinks;
    tocMobile.innerHTML = tocLinks;
    if (!tocLinks) {
      tocBlock.style.display = "none";
      tocMobileDetails.style.display = "none";
    }
  }

  const openDrawer = () => document.body.classList.add("drawer-open");
  const closeDrawer = () => document.body.classList.remove("drawer-open");

  const menuBtn = appMain.querySelector("#menuBtn");
  const closeBtn = appMain.querySelector("#closeBtn");
  const scrim = appMain.querySelector("#scrim");
  menuBtn?.addEventListener("click", openDrawer);
  closeBtn?.addEventListener("click", closeDrawer);
  scrim?.addEventListener("click", closeDrawer);

  const onMenuClick = (event) => {
    const toggleNode = event.target.closest("[data-caret], [data-group-toggle]");
    if (toggleNode) {
      event.preventDefault();
      const groupId = toggleNode.getAttribute("data-caret") || toggleNode.getAttribute("data-group-toggle");
      if (!groupId) return;
      contentExpanded[groupId] = !contentExpanded[groupId];
      render();
      return;
    }
    if (event.target.closest("a")) closeDrawer();
  };
  const onMenuKeydown = (event) => {
    const toggleNode = event.target.closest("[data-group-toggle]");
    if (!toggleNode) return;
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    const groupId = toggleNode.getAttribute("data-group-toggle");
    if (!groupId) return;
    contentExpanded[groupId] = !contentExpanded[groupId];
    render();
  };
  const drawer = appMain.querySelector("#drawer");
  const onDrawerAnyLink = (event) => {
    if (event.target.closest("a")) closeDrawer();
  };
  sidebar.addEventListener("click", onMenuClick);
  drawerMenu.addEventListener("click", onMenuClick);
  sidebar.addEventListener("keydown", onMenuKeydown);
  drawerMenu.addEventListener("keydown", onMenuKeydown);
  drawer?.addEventListener("click", onDrawerAnyLink);

  const tocClick = (event) => {
    const link = event.target.closest("[data-to]");
    if (!link) return;
    event.preventDefault();
    const node = article.querySelector(`#${CSS.escape(link.getAttribute("data-to"))}`);
    if (node) node.scrollIntoView({ block: "start" });
  };
  main.addEventListener("click", tocClick);

  contentSpyHandler = () => {
    if (!isDoc) return;
    const headings = article.querySelectorAll("h2,h3");
    let activeId = "";
    headings.forEach((heading) => {
      const top = heading.getBoundingClientRect().top;
      if (top < 120) activeId = heading.id;
    });
    main.querySelectorAll(".toc a, .toc-m a").forEach((link) => {
      link.classList.toggle("on", link.getAttribute("data-to") === activeId);
    });
  };
  appMain.addEventListener("scroll", contentSpyHandler, { passive: true });
  contentSpyHandler();

  if (isDoc) {
    const readingState = state.reading.scrollOrOpenState[chapterId] || { scrollTop: 0 };
    const savedTop = Math.max(0, Number(readingState.scrollTop || 0));
    requestAnimationFrame(() => {
      appMain.scrollTop = savedTop;
      contentSpyHandler?.();
    });

    contentScrollSaveHandler = () => {
      const current = state.reading.scrollOrOpenState[chapterId] || {};
      state.reading.scrollOrOpenState[chapterId] = { ...current, scrollTop: appMain.scrollTop };
      saveState(state);
    };
    appMain.addEventListener("scroll", contentScrollSaveHandler, { passive: true });
  }

  contentCleanupHandlers.push(() => {
    menuBtn?.removeEventListener("click", openDrawer);
    closeBtn?.removeEventListener("click", closeDrawer);
    scrim?.removeEventListener("click", closeDrawer);
    sidebar.removeEventListener("click", onMenuClick);
    drawerMenu.removeEventListener("click", onMenuClick);
    sidebar.removeEventListener("keydown", onMenuKeydown);
    drawerMenu.removeEventListener("keydown", onMenuKeydown);
    drawer?.removeEventListener("click", onDrawerAnyLink);
    main.removeEventListener("click", tocClick);
  });
}

function renderSettingsPage() {
  appMain.innerHTML = `
    <section class="panel">
      <h2>数据管理</h2>
      <div class="stack">
        <button id="export-json" class="btn">导出 JSON</button>
        <label>导入 JSON 文件
          <input id="import-file" type="file" accept="application/json">
        </label>
        <label>或粘贴 JSON
          <textarea id="import-text" rows="8" placeholder='{"app":"Jacob"}'></textarea>
        </label>
        <button id="apply-import" class="btn">执行导入</button>
        <p id="import-result" class="result-text" aria-live="polite">${escapeHTML(settingsImportStatusMessage)}</p>
      </div>
    </section>
    <section class="panel">
      <h2>清除数据</h2>
      <p>清除后将回到首次确认状态。</p>
      <div class="stack">
        <button id="clear-step1" class="btn btn-danger">清除全部数据</button>
        <button id="clear-step2" class="btn btn-danger${clearArmed ? "" : " hidden"}">确认清除</button>
      </div>
    </section>
    <section class="panel">
      <h2>隐私说明</h2>
      <p>数据只保存在本机浏览器中，不会上传到任何服务器。无账号。</p>
    </section>
    <section class="panel">
      <h2>添加到主屏幕</h2>
      <p>iOS Safari：分享按钮 → 添加到主屏幕</p>
      <p>Android Chrome：浏览器菜单 → 添加到主屏幕</p>
    </section>
    <section class="panel">
      <h2>关于</h2>
      <p>${APP_NAME}：用于个人训练记录与阅读的本地手机网页。</p>
    </section>
  `;
  attachSettingsHandlers();
}

function checkInToday() {
  const key = localDateKey();
  state.checkins[key] = true;
  saveState(state);
}

function syncSessionSummary() {
  if (!trainSummaryData) return;
  const totalEl = document.querySelector("#summary-total-sec");
  const setsEl = document.querySelector("#summary-full-sets");
  const squeezeEl = document.querySelector("#summary-squeeze-sec");
  const todayEl = document.querySelector("#summary-today-total");
  const partialEl = document.querySelector("#summary-partial-phase");
  const summaryNum = (value) => `<strong class="summary-num">${value}</strong>`;
  if (totalEl) totalEl.innerHTML = `这次实际训练了 ${summaryNum(trainSummaryData.totalSec)} 秒`;
  if (setsEl) setsEl.innerHTML = `完成了 ${summaryNum(trainSummaryData.fullSets)} 组`;
  if (squeezeEl) squeezeEl.innerHTML = `一共提肛了 ${summaryNum(trainSummaryData.squeezeSec)} 秒`;
  if (todayEl) {
    const formatted = formatDurationCN(trainSummaryData.todayTotalSec);
    todayEl.innerHTML = `今天累计 ${summaryNum(trainSummaryData.todayFullSets)} 组，${summaryNum(formatted)}`;
  }
  if (partialEl) {
    if (trainSummaryData.partialPhase) {
      partialEl.classList.remove("hidden");
      partialEl.innerHTML = `最后一组做到${trainSummaryData.partialPhase.label}第 ${summaryNum(trainSummaryData.partialPhase.second)} 秒`;
    } else {
      partialEl.classList.add("hidden");
      partialEl.textContent = "";
    }
  }
}

function finalizeCompletedSession() {
  if (completedSessionHandled) return;
  const summary = timer.getSessionSummary();
  const todayKey = localDateKey();
  const trainingByDay = ensureTrainingByDay();
  const prev = trainingByDay[todayKey] || { totalSec: 0, fullSets: 0 };
  const prevTotalSec = Math.max(0, Number(prev.totalSec) || 0);
  const prevFullSets = Math.max(0, Number(prev.fullSets) || 0);
  // Preview only: already-recorded total + this session. Persist on commit.
  trainSummaryData = {
    ...summary,
    todayTotalSec: prevTotalSec + summary.totalSec,
    todayFullSets: prevFullSets + summary.fullSets
  };
  trainSummaryView = true;
  completedSessionHandled = true;
}

function commitSessionRecord() {
  if (!trainSummaryData || trainRecordedView) return;
  const todayKey = localDateKey();
  const trainingByDay = ensureTrainingByDay();
  trainingByDay[todayKey] = {
    totalSec: trainSummaryData.todayTotalSec,
    fullSets: trainSummaryData.todayFullSets
  };
  checkInToday();
  trainRecordedView = true;
  trainSummaryView = false;
}

function resetTrainSessionView() {
  trainSummaryView = false;
  trainRecordedView = false;
  trainSummaryData = null;
  completedSessionHandled = false;
  lastPhaseForCue = null;
  window.clearTimeout(phaseCueTimerId);
}

function paintTimer(snapshot) {
  const panelEl = document.querySelector("#timer-panel");
  const elapsedEl = document.querySelector("#timer-elapsed");
  const phaseLabelEl = document.querySelector("#train-phase-label");
  const phaseRemainingEl = document.querySelector("#train-phase-remaining");
  const fullSetsEl = document.querySelector("#train-full-sets");
  const startBtn = document.querySelector("#start-train");
  const pauseBtn = document.querySelector("#pause-train");
  const resumeBtn = document.querySelector("#resume-train");
  const finishBtn = document.querySelector("#finish-train");
  const summaryWrap = document.querySelector("#train-summary");
  const summaryCheckinBtn = document.querySelector("#summary-checkin");
  const summaryDismissBtn = document.querySelector("#summary-dismiss");
  const paceTopEl = document.querySelector("#train-pace-top");
  const doneStateEl = document.querySelector("#train-status-text, #done-state");
  const recordedDoneEl = document.querySelector("#recorded-done");
  const doneFinishBtn = document.querySelector("#done-finish");
  const paceRecordedEl = document.querySelector("#train-pace-recorded");
  if (!panelEl || !elapsedEl || !phaseLabelEl || !phaseRemainingEl || !fullSetsEl) return;
  syncViewportLayoutVars();

  if (snapshot.status !== "completed" && trainSummaryView) {
    resetTrainSessionView();
  }

  if (snapshot.status === "completed") {
    finalizeCompletedSession();
  }

  elapsedEl.textContent = formatElapsedMs(snapshot.elapsedMs);

  if (snapshot.status === "idle") {
    phaseLabelEl.textContent = "提肛";
    phaseRemainingEl.textContent = String(SQUEEZE_SEC);
    fullSetsEl.textContent = "已完成 0 组";
    lastPhaseForCue = null;
  } else {
    phaseLabelEl.textContent = snapshot.phaseLabel || "提肛";
    phaseRemainingEl.textContent = String(snapshot.phaseRemainingSec || SQUEEZE_SEC);
    fullSetsEl.textContent = `已完成 ${snapshot.fullSets || 0} 组`;
  }

  if (snapshot.status === "running" && snapshot.phase && lastPhaseForCue && lastPhaseForCue !== snapshot.phase) {
    phaseLabelEl.classList.remove("phase-pulse");
    void phaseLabelEl.offsetWidth;
    phaseLabelEl.classList.add("phase-pulse");
    window.clearTimeout(phaseCueTimerId);
    phaseCueTimerId = window.setTimeout(() => {
      phaseLabelEl.classList.remove("phase-pulse");
    }, 380);
    try {
      if (navigator.vibrate) navigator.vibrate(35);
    } catch (_error) {
      // Ignore vibration failures.
    }
  }
  if (snapshot.phase) lastPhaseForCue = snapshot.phase;

  const phaseName = snapshot.phase || "squeeze";
  panelEl.classList.toggle("phase-squeeze", phaseName === "squeeze");
  panelEl.classList.toggle("phase-relax", phaseName === "relax");
  panelEl.classList.toggle("is-running", snapshot.status === "running");
  panelEl.classList.toggle("is-paused", snapshot.status === "paused");
  panelEl.classList.toggle("is-completed", snapshot.status === "completed");
  panelEl.classList.toggle("show-summary", snapshot.status === "completed" && trainSummaryView && !trainRecordedView);
  panelEl.classList.toggle("is-recorded-screen", snapshot.status === "completed" && trainRecordedView);
  if (appMain) appMain.classList.toggle("train-recorded-layout", snapshot.status === "completed" && trainRecordedView);
  const elapsedMs = Math.max(0, Number(snapshot.elapsedMs) || 0);
  const cycleMs = (snapshot.phase === "relax" ? RELAX_SEC : SQUEEZE_SEC) * 1000;
  const phaseMs = snapshot.phase === "relax"
    ? elapsedMs % ((SQUEEZE_SEC + RELAX_SEC) * 1000) - (SQUEEZE_SEC * 1000)
    : elapsedMs % ((SQUEEZE_SEC + RELAX_SEC) * 1000);
  const safePhaseMs = Math.max(0, phaseMs);
  const progressDeg = (safePhaseMs / cycleMs) * 360;
  panelEl.style.setProperty("--timer-ring-progress", `${progressDeg}deg`);

  if (snapshot.status === "completed" && trainRecordedView) {
    summaryWrap?.classList.add("hidden");
    paceTopEl?.classList.add("hidden");
    recordedDoneEl?.classList.remove("hidden");
    paceRecordedEl?.classList.remove("hidden");
    startBtn?.classList.add("hidden");
    pauseBtn?.classList.add("hidden");
    resumeBtn?.classList.add("hidden");
    finishBtn?.classList.add("hidden");
    summaryCheckinBtn?.classList.add("hidden");
    summaryDismissBtn?.classList.add("hidden");
    doneFinishBtn?.classList.remove("hidden");
    if (doneStateEl) doneStateEl.textContent = "";
    return;
  }

  recordedDoneEl?.classList.add("hidden");
  paceRecordedEl?.classList.add("hidden");
  doneFinishBtn?.classList.add("hidden");

  if (snapshot.status === "completed" && trainSummaryView) {
    summaryWrap?.classList.remove("hidden");
    paceTopEl?.classList.add("hidden");
    syncSessionSummary();
  } else {
    summaryWrap?.classList.add("hidden");
    paceTopEl?.classList.remove("hidden");
  }

  startBtn?.classList.toggle("hidden", snapshot.status !== "idle");
  pauseBtn?.classList.toggle("hidden", snapshot.status !== "running");
  resumeBtn?.classList.toggle("hidden", snapshot.status !== "paused");
  finishBtn?.classList.toggle("hidden", !(snapshot.status === "running" || snapshot.status === "paused"));
  summaryCheckinBtn?.classList.toggle("hidden", !(snapshot.status === "completed" && trainSummaryView && !trainRecordedView));
  summaryDismissBtn?.classList.toggle("hidden", !(snapshot.status === "completed" && trainSummaryView && !trainRecordedView));
  if (doneStateEl) {
    if (snapshot.status === "paused") {
      doneStateEl.textContent = "已暂停";
    } else if (snapshot.status === "running" || (snapshot.status === "completed" && trainSummaryView)) {
      doneStateEl.textContent = "";
    } else if (snapshot.status === "idle") {
      doneStateEl.textContent = "尚未开始";
    } else {
      doneStateEl.textContent = trainStatusMessage || "";
    }
  }
}

function attachTimerButtons() {
  const startBtn = document.querySelector("#start-train");
  const pauseBtn = document.querySelector("#pause-train");
  const resumeBtn = document.querySelector("#resume-train");
  const finishBtn = document.querySelector("#finish-train");
  const summaryCheckinBtn = document.querySelector("#summary-checkin");
  const summaryDismissBtn = document.querySelector("#summary-dismiss");

  startBtn?.addEventListener("click", () => {
    resetTrainSessionView();
    timer.start();
  });
  pauseBtn?.addEventListener("click", () => timer.pause("manual"));
  resumeBtn?.addEventListener("click", () => timer.resume());
  finishBtn?.addEventListener("click", () => timer.finish());
  summaryCheckinBtn?.addEventListener("click", () => {
    commitSessionRecord();
    paintTimer(timer.getSnapshot());
  });
  summaryDismissBtn?.addEventListener("click", () => {
    resetTrainSessionView();
    timer.resetToIdle();
  });
  document.querySelector("#done-finish")?.addEventListener("click", () => {
    resetTrainSessionView();
    timer.resetToIdle();
    setRoute(ROUTES.HOME);
  });
}

function doneStateMessage(message) {
  trainStatusMessage = message;
}

function describeImportError(error) {
  const message = error instanceof Error ? String(error.message || "").trim() : "";
  const known = new Set([
    "请先选择文件或粘贴 JSON",
    "checkins 必须是对象",
    "checkins 含无效日期或值",
    "导入数据必须是对象",
    "app 字段无效",
    "version 字段无效",
    "consentAcceptedAt 字段无效"
  ]);
  if (known.has(message)) {
    return message.startsWith("请先") ? message : `导入失败：${message}`;
  }
  return "导入失败：内容格式不正确，请使用本应用导出的 JSON";
}

function attachSettingsHandlers() {
  const exportBtn = document.querySelector("#export-json");
  const importFile = document.querySelector("#import-file");
  const importText = document.querySelector("#import-text");
  const importButton = document.querySelector("#apply-import");
  const clearStep1 = document.querySelector("#clear-step1");
  const clearStep2 = document.querySelector("#clear-step2");

  exportBtn?.addEventListener("click", () => {
    const payload = exportState(state);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `pelvic-app-export-${localDateKey()}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  });

  importButton?.addEventListener("click", async () => {
    settingsImportStatusMessage = "";
    try {
      let text = (importText?.value || "").trim();
      if (!text && importFile && importFile.files && importFile.files[0]) {
        text = await importFile.files[0].text();
      }
      if (!text) {
        throw new Error("请先选择文件或粘贴 JSON");
      }
      const parsed = JSON.parse(text);
      state = importStateFromPayload(parsed);
      clearArmed = false;
      settingsImportStatusMessage = "导入成功";
      render();
    } catch (error) {
      settingsImportStatusMessage = describeImportError(error);
      render();
    }
  });

  clearStep1?.addEventListener("click", () => {
    clearArmed = true;
    render();
  });

  clearStep2?.addEventListener("click", () => {
    state = clearState();
    clearArmed = false;
    timer.resetToIdle();
    saveState(state);
    setRoute(ROUTES.CONSENT);
  });
}

function renderNotFound() {
  appMain.innerHTML = `
    <section class="panel">
      <h1>页面不存在</h1>
      <button class="btn" id="go-home">返回今日</button>
    </section>
  `;
  document.querySelector("#go-home")?.addEventListener("click", () => setRoute(ROUTES.HOME));
}

async function render() {
  const route = parseHashRoute();
  const routeChanged = route !== lastRenderRoute;
  lastRenderRoute = route;
  cleanupContentMode();
  clearAppHeader();
  appMain?.classList.remove("train-recorded-layout");
  if (route !== ROUTES.SETTINGS) {
    settingsImportStatusMessage = "";
  }
  renderNav(route);

  if (!hasConsent() && route !== ROUTES.CONSENT) {
    setRoute(ROUTES.CONSENT);
    return;
  }
  if (hasConsent() && route === ROUTES.CONSENT) {
    setRoute(ROUTES.HOME);
    return;
  }

  try {
    if (route === "/plan") {
      setRoute(ROUTES.TRAIN);
      return;
    }
    if (route === ROUTES.CONSENT) {
      setDocMode(false);
      return renderConsentPage();
    }
    if (route === ROUTES.HOME) {
      setDocMode(false);
      return renderHomePage();
    }
    if (route === ROUTES.TRAIN) {
      setDocMode(false);
      return renderTrainPage();
    }
    if (route === ROUTES.CALENDAR) {
      setDocMode(false);
      return renderCalendarPage();
    }
    if (route === ROUTES.SETTINGS) {
      setDocMode(false);
      return renderSettingsPage();
    }

    const chapterId = getContentChapterId(route);
    if (chapterId) {
      setDocMode(true);
      return renderContentPage(chapterId, { autoExpandCurrentGroup: routeChanged });
    }

    setDocMode(false);
    renderNotFound();
  } catch (_error) {
    setDocMode(false);
    appMain.innerHTML = `
      <section class="panel">
        <h1>加载失败</h1>
        <p>请稍后重试</p>
      </section>
    `;
  }
}

function scheduleNextMidnightCheck() {
  window.clearTimeout(dateWatcherMidnightTimeoutId);
  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  const waitMs = Math.max(1000, nextMidnight.getTime() - now.getTime() + MIDNIGHT_BUFFER_MS);
  dateWatcherMidnightTimeoutId = window.setTimeout(() => {
    handleDateRolloverCheck("midnight");
  }, waitMs);
}

function handleDateRolloverCheck(_reason) {
  const now = new Date();
  const nextKey = localDateKey(now);
  const previousDate = new Date(
    Number(lastKnownDateKey.slice(0, 4)),
    Number(lastKnownDateKey.slice(5, 7)) - 1,
    Number(lastKnownDateKey.slice(8, 10))
  );
  if (nextKey !== lastKnownDateKey) {
    const wasViewingCurrentMonth = isSameMonth(calendarViewDate, previousDate);
    lastKnownDateKey = nextKey;
    if (wasViewingCurrentMonth) {
      calendarViewDate = new Date(now.getFullYear(), now.getMonth(), 1);
    }
    render();
  }
  scheduleNextMidnightCheck();
}

function startDateWatchers() {
  if (!dateWatcherIntervalId) {
    dateWatcherIntervalId = window.setInterval(() => handleDateRolloverCheck("interval"), DATE_WATCH_INTERVAL_MS);
  }
  scheduleNextMidnightCheck();
}

timer.addEventListener("update", (event) => {
  const snapshot = event.detail;
  paintTimer(snapshot);
});

window.addEventListener("resize", () => {
  syncViewportLayoutVars();
}, { passive: true });

window.addEventListener("hashchange", () => {
  const route = parseHashRoute();
  if (trainSummaryView && route !== ROUTES.TRAIN) {
    resetTrainSessionView();
    timer.resetToIdle();
  }
  render();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    handleDateRolloverCheck("visible");
    timer.emitUpdate();
  }
});

window.addEventListener("focus", () => {
  handleDateRolloverCheck("focus");
  timer.emitUpdate();
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js?v=19").catch(() => {
      // Ignore registration errors.
    });
  });
}

if (!location.hash) setRoute(ROUTES.HOME);
startDateWatchers();
render();
