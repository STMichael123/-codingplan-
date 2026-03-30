const DEFAULT_SETTINGS = {
  enabled: true,
  autoConfirm: true,
  targetCycle: "quarterly",
  targetTier: "pro",
  scheduleEnabled: true,
  scheduledTime: "10:00:00",
  warmupSeconds: 20,
  burstIntervalMs: 120,
  guardEnabled: true,
  guardBeforeSeconds: 180,
  guardAfterSeconds: 90,
  softRefreshEnabled: true,
  softRefreshCooldownMs: 4000,
  prewarmToggleEnabled: true,
  prewarmLeadSeconds: 30,
  scanIntervalMs: 800,
  subscribeTexts: ["特惠订阅", "即刻订阅", "订阅", "立即购买"],
  confirmTexts: ["确认支付", "立即支付", "去支付", "确认订阅", "提交订单"],
  crowdedTexts: ["当前页面人数较多", "访问人数较多", "页面人数较多", "稍后再试"]
};

const TIER_KEYWORDS = {
  lite: ["lite", "3xclaudepro", "适合小型repo"],
  pro: ["pro", "5xlite", "最受欢迎"],
  max: ["max", "20xlite", "量大管饱"]
};

const CYCLE_KEYWORDS = {
  monthly: ["连续包月", "包月"],
  quarterly: ["连续包季", "包季"],
  yearly: ["连续包年", "包年"]
};

let settings = { ...DEFAULT_SETTINGS };
let statusBox;
let scanTimer;
let observer;
let lastActionAt = 0;
let lastStatusText = "";
let navigationGuardInstalled = false;
let lastSoftRefreshAt = 0;
let softRefreshTimer;
const runtimeStatus = {
  panelState: "idle",
  phaseLabel: "初始化",
  targetLabel: "连续包季 / Pro",
  countdownText: "-",
  pageState: "未检查",
  cycleState: "未检查",
  planState: "未检查",
  buttonState: "未检查",
  lastAction: "等待初始化",
  scanCount: 0,
  softRefreshCount: 0,
  subscribeClickCount: 0,
  confirmClickCount: 0,
  lastUpdatedAt: 0,
  events: []
};

function normalizeText(value) {
  return (value || "").replace(/\s+/g, "").toLowerCase();
}

function getTextList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }

  return String(value || "")
    .split(/[，,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function toNumber(value, fallback) {
  const result = Number(value);
  return Number.isFinite(result) ? result : fallback;
}

function parseTimeParts(value) {
  const match = String(value || "").trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);

  if (!match) {
    return { hours: 10, minutes: 0, seconds: 0 };
  }

  return {
    hours: Math.min(23, Number(match[1])),
    minutes: Math.min(59, Number(match[2])),
    seconds: Math.min(59, Number(match[3] || 0))
  };
}

function getNextScheduledTime() {
  const now = new Date();
  const time = parseTimeParts(settings.scheduledTime);
  const target = new Date(now);
  target.setHours(time.hours, time.minutes, time.seconds, 0);

  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }

  return target;
}

function getCurrentOrNextScheduledTime() {
  const now = new Date();
  const time = parseTimeParts(settings.scheduledTime);
  const target = new Date(now);
  target.setHours(time.hours, time.minutes, time.seconds, 0);

  if (now.getTime() < target.getTime() + Math.max(0, toNumber(settings.guardAfterSeconds, DEFAULT_SETTINGS.guardAfterSeconds)) * 1000) {
    return target;
  }

  target.setDate(target.getDate() + 1);
  return target;
}

function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts = [];

  if (hours > 0) {
    parts.push(`${hours}小时`);
  }

  if (hours > 0 || minutes > 0) {
    parts.push(`${minutes}分`);
  }

  parts.push(`${seconds}秒`);
  return parts.join("");
}

function formatClock(timestamp) {
  if (!timestamp) {
    return "--:--:--";
  }

  const date = new Date(timestamp);
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getCycleLabel(cycle) {
  const labels = {
    monthly: "连续包月",
    quarterly: "连续包季",
    yearly: "连续包年"
  };

  return labels[cycle] || cycle || "未知周期";
}

function getTierLabel(tier) {
  const labels = {
    lite: "Lite",
    pro: "Pro",
    max: "Max"
  };

  return labels[tier] || String(tier || "").toUpperCase() || "未知档位";
}

function pushRuntimeEvent(message) {
  if (!message) {
    return;
  }

  const normalized = String(message).trim();
  if (!normalized) {
    return;
  }

  const currentTop = runtimeStatus.events[0];
  if (currentTop && currentTop.message === normalized) {
    return;
  }

  runtimeStatus.events.unshift({
    time: Date.now(),
    message: normalized
  });

  runtimeStatus.events = runtimeStatus.events.slice(0, 5);
}

function renderStatus() {
  if (!statusBox) {
    statusBox = document.createElement("div");
    statusBox.className = "glm-auto-buyer-status";
    document.documentElement.appendChild(statusBox);
  }

  const eventsHtml = runtimeStatus.events.length > 0
    ? runtimeStatus.events.map((item) => `<li><span>${escapeHtml(formatClock(item.time))}</span><span>${escapeHtml(item.message)}</span></li>`).join("")
    : "<li><span>--:--:--</span><span>还没有记录到有效动作</span></li>";

  statusBox.dataset.state = runtimeStatus.panelState;
  statusBox.innerHTML = `
    <div class="glm-auto-buyer-header">
      <strong>GLM Coding Auto Buyer</strong>
      <span>${escapeHtml(runtimeStatus.phaseLabel)}</span>
    </div>
    <div class="glm-auto-buyer-grid">
      <div><span>目标</span><b>${escapeHtml(runtimeStatus.targetLabel)}</b></div>
      <div><span>倒计时</span><b>${escapeHtml(runtimeStatus.countdownText)}</b></div>
      <div><span>页面</span><b>${escapeHtml(runtimeStatus.pageState)}</b></div>
      <div><span>周期</span><b>${escapeHtml(runtimeStatus.cycleState)}</b></div>
      <div><span>套餐</span><b>${escapeHtml(runtimeStatus.planState)}</b></div>
      <div><span>按钮</span><b>${escapeHtml(runtimeStatus.buttonState)}</b></div>
    </div>
    <div class="glm-auto-buyer-detail">
      <span>最近动作</span>
      <p>${escapeHtml(runtimeStatus.lastAction)}</p>
    </div>
    <div class="glm-auto-buyer-stats">
      <span>扫描 ${runtimeStatus.scanCount}</span>
      <span>唤醒 ${runtimeStatus.softRefreshCount}</span>
      <span>订阅点击 ${runtimeStatus.subscribeClickCount}</span>
      <span>确认点击 ${runtimeStatus.confirmClickCount}</span>
      <span>更新于 ${escapeHtml(formatClock(runtimeStatus.lastUpdatedAt))}</span>
    </div>
    <div class="glm-auto-buyer-log">
      <span>最近记录</span>
      <ul>${eventsHtml}</ul>
    </div>
  `;
}

function isWithinGuardWindow() {
  if (!settings.guardEnabled) {
    return false;
  }

  const target = getCurrentOrNextScheduledTime().getTime();
  const now = Date.now();
  const beforeMs = Math.max(0, toNumber(settings.guardBeforeSeconds, DEFAULT_SETTINGS.guardBeforeSeconds)) * 1000;
  const afterMs = Math.max(0, toNumber(settings.guardAfterSeconds, DEFAULT_SETTINGS.guardAfterSeconds)) * 1000;

  return now >= target - beforeMs && now <= target + afterMs;
}

function getGuardMessage() {
  return `当前处于 ${settings.scheduledTime} 抢购保护时段，刷新、关闭或离开页面会增加被拥挤页拦截的概率。建议留在当前页面继续等待。`;
}

function isCrowdedPage() {
  const pageText = normalizeText(document.body?.innerText || document.documentElement?.innerText || "");
  return getTextList(settings.crowdedTexts).map(normalizeText).some((item) => item && pageText.includes(item));
}

function installNavigationGuard() {
  if (navigationGuardInstalled) {
    return;
  }

  document.addEventListener("keydown", (event) => {
    if (!isWithinGuardWindow()) {
      return;
    }

    const key = String(event.key || "").toLowerCase();
    const blockedReload = key === "f5" || ((event.ctrlKey || event.metaKey) && key === "r");

    if (!blockedReload) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    updateStatus("error", `已阻止刷新。${getGuardMessage()}`);
  }, true);

  window.addEventListener("beforeunload", (event) => {
    if (!isWithinGuardWindow()) {
      return undefined;
    }

    const message = getGuardMessage();
    event.preventDefault();
    event.returnValue = message;
    return message;
  });

  document.addEventListener("click", (event) => {
    if (!isWithinGuardWindow()) {
      return;
    }

    const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!anchor) {
      return;
    }

    const href = anchor.getAttribute("href") || "";
    const target = anchor.getAttribute("target") || "";
    const isHash = href.startsWith("#");
    const isJavascript = href.toLowerCase().startsWith("javascript:");
    const isSamePage = anchor.origin === window.location.origin && anchor.pathname === window.location.pathname;
    const opensNewTab = target === "_blank" || event.ctrlKey || event.metaKey;

    if (isHash || isJavascript || isSamePage || opensNewTab) {
      return;
    }

    const confirmed = window.confirm(getGuardMessage());
    if (!confirmed) {
      event.preventDefault();
      event.stopPropagation();
      updateStatus("error", "已取消离开当前页面。继续保持页面停留，等待抢购时刻。 ");
    }
  }, true);

  navigationGuardInstalled = true;
}

function isVisible(element) {
  if (!element) {
    return false;
  }

  const style = window.getComputedStyle(element);
  const rect = element.getBoundingClientRect();

  return style.visibility !== "hidden" && style.display !== "none" && rect.width > 0 && rect.height > 0;
}

function isPotentialClickable(element) {
  if (!element) {
    return false;
  }

  const role = (element.getAttribute("role") || "").toLowerCase();
  const tabIndex = element.getAttribute("tabindex");
  const tagName = element.tagName.toLowerCase();
  const className = String(element.className || "").toLowerCase();
  const style = window.getComputedStyle(element);

  return tagName === "button"
    || tagName === "a"
    || role === "button"
    || role === "tab"
    || tabIndex === "0"
    || style.cursor === "pointer"
    || className.includes("btn")
    || className.includes("button")
    || className.includes("tab");
}

function isDisabledElement(element) {
  if (!element) {
    return true;
  }

  const className = String(element.className || "").toLowerCase();
  const ariaDisabled = String(element.getAttribute("aria-disabled") || "").toLowerCase() === "true";
  const hasDisabledAttr = element.hasAttribute("disabled");
  const style = window.getComputedStyle(element);

  return hasDisabledAttr
    || ariaDisabled
    || style.pointerEvents === "none"
    || style.cursor === "not-allowed"
    || className.includes("disabled")
    || className.includes("disable")
    || className.includes("gray")
    || className.includes("grey");
}

function updateStatus(state, detail) {
  runtimeStatus.panelState = state;
  runtimeStatus.targetLabel = `${getCycleLabel(settings.targetCycle)} / ${getTierLabel(settings.targetTier)}`;
  runtimeStatus.lastUpdatedAt = Date.now();

  if (detail) {
    runtimeStatus.lastAction = String(detail).trim();
  }

  if (detail && detail !== lastStatusText && state !== "idle") {
    pushRuntimeEvent(detail);
  }

  lastStatusText = detail;
  renderStatus();
}

function updateStatusMeta(patch) {
  Object.assign(runtimeStatus, patch);
  runtimeStatus.targetLabel = `${getCycleLabel(settings.targetCycle)} / ${getTierLabel(settings.targetTier)}`;
  runtimeStatus.lastUpdatedAt = Date.now();
  renderStatus();
}

function clickElement(element) {
  if (!element || !isVisible(element)) {
    return false;
  }

  element.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
  element.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  element.click();
  element.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  return true;
}

function findByText(root, selector, texts) {
  const normalizedTexts = texts.map(normalizeText);
  const nodes = Array.from(root.querySelectorAll(selector));

  const matches = nodes
    .filter(isVisible)
    .map((node) => {
      const text = normalizeText(node.innerText || node.textContent);
      const matched = normalizedTexts.some((target) => text.includes(target));

      if (!matched) {
        return null;
      }

      const textLength = text.length || 9999;
      const rect = node.getBoundingClientRect();
      const area = Math.round(rect.width * rect.height) || 999999;

      return {
        node,
        score: (isPotentialClickable(node) ? 1000000 : 0) - textLength - area
      };
    })
    .filter(Boolean)
    .sort((left, right) => right.score - left.score);

  return matches[0]?.node || null;
}

function ensureCycleSelected() {
  const cycleTab = getCycleTab(settings.targetCycle);

  if (!cycleTab) {
    return false;
  }

  const text = normalizeText(cycleTab.innerText || cycleTab.textContent);
  const alreadyActive = ["active", "selected", "current"].some((token) => cycleTab.className.toLowerCase().includes(token))
    || cycleTab.getAttribute("aria-selected") === "true"
    || cycleTab.getAttribute("data-active") === "true";

  if (alreadyActive) {
    return true;
  }

  return clickElement(cycleTab);
}

function getCycleTab(cycle) {
  const targets = CYCLE_KEYWORDS[cycle] || CYCLE_KEYWORDS.quarterly;
  return findByText(document, "button, a, div, span", targets);
}

function getAlternateCycle() {
  return Object.keys(CYCLE_KEYWORDS).find((cycle) => cycle !== settings.targetCycle && getCycleTab(cycle));
}

function scoreCard(element, tierKeywords, cycleKeywords) {
  const text = normalizeText(element.innerText || element.textContent);
  let score = 0;

  if (tierKeywords.some((item) => text.includes(item))) {
    score += 5;
  }

  if (cycleKeywords.some((item) => text.includes(item))) {
    score += 3;
  }

  if (settings.subscribeTexts.map(normalizeText).some((item) => text.includes(item))) {
    score += 2;
  }

  return score;
}

function findPlanCard() {
  const tierKeywords = (TIER_KEYWORDS[settings.targetTier] || TIER_KEYWORDS.pro).map(normalizeText);
  const cycleKeywords = (CYCLE_KEYWORDS[settings.targetCycle] || CYCLE_KEYWORDS.quarterly).map(normalizeText);
  const candidates = Array.from(document.querySelectorAll("section, article, div, li"))
    .filter(isVisible)
    .map((element) => ({
      element,
      score: scoreCard(element, tierKeywords, cycleKeywords)
    }))
    .filter((item) => item.score >= 7)
    .sort((left, right) => right.score - left.score);

  return candidates[0]?.element || null;
}

function clickSubscribeInCard(card) {
  if (!card) {
    return false;
  }

  const button = getSubscribeButtonInCard(card);
  if (isDisabledElement(button)) {
    return false;
  }

  return clickElement(button);
}

function getSubscribeButtonInCard(card) {
  if (!card) {
    return null;
  }

  return findByText(card, "button, a, div[role='button'], span", settings.subscribeTexts);
}

function clickConfirmButton() {
  if (!settings.autoConfirm) {
    return false;
  }

  const confirmButton = findByText(document, "button, a, div[role='button'], span", settings.confirmTexts);
  return clickElement(confirmButton);
}

function shouldThrottle() {
  return Date.now() - lastActionAt < 1200;
}

function shouldSoftRefresh() {
  return Date.now() - lastSoftRefreshAt >= Math.max(800, toNumber(settings.softRefreshCooldownMs, DEFAULT_SETTINGS.softRefreshCooldownMs));
}

function shouldRunPrewarmToggle(schedulerState) {
  if (!settings.prewarmToggleEnabled) {
    return false;
  }

  if (schedulerState.mode !== "warmup") {
    return false;
  }

  const leadMs = Math.max(1, toNumber(settings.prewarmLeadSeconds, DEFAULT_SETTINGS.prewarmLeadSeconds)) * 1000;
  return schedulerState.waitMs > 0 && schedulerState.waitMs <= leadMs && shouldSoftRefresh();
}

function scheduleSoftRefreshFollowup(delayMs) {
  if (softRefreshTimer) {
    window.clearTimeout(softRefreshTimer);
  }

  softRefreshTimer = window.setTimeout(() => {
    softRefreshTimer = undefined;
    runAutomation();
  }, delayMs);
}

function triggerSoftRefresh(button, reason = "gray-button") {
  if (!settings.softRefreshEnabled || !shouldSoftRefresh()) {
    return false;
  }

  lastSoftRefreshAt = Date.now();
  runtimeStatus.softRefreshCount += 1;
  const statusText = reason === "prewarm-toggle"
    ? "已进入预热切换窗口，正在提前无刷新唤醒页面状态。"
    : "检测到目标按钮仍是灰色，正在尝试无刷新唤醒页面状态。";
  updateStatusMeta({
    buttonState: reason === "prewarm-toggle" ? "预热唤醒中" : "按钮灰色，尝试唤醒"
  });
  updateStatus("running", statusText);

  const alternateCycle = getAlternateCycle();
  if (alternateCycle) {
    const alternateTab = getCycleTab(alternateCycle);
    if (clickElement(alternateTab)) {
      scheduleSoftRefreshFollowup(180);
      window.setTimeout(() => {
        const targetTab = getCycleTab(settings.targetCycle);
        clickElement(targetTab);
        if (button) {
          button.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
        }
      }, 90);
      return true;
    }
  }

  const targetTab = getCycleTab(settings.targetCycle);
  if (clickElement(targetTab)) {
    scheduleSoftRefreshFollowup(120);
    return true;
  }

  return false;
}

function getSchedulerState() {
  if (!settings.scheduleEnabled) {
    return {
      mode: "normal",
      waitMs: 0,
      nextDelayMs: Math.max(300, toNumber(settings.scanIntervalMs, DEFAULT_SETTINGS.scanIntervalMs))
    };
  }

  const now = Date.now();
  const nextTarget = getNextScheduledTime().getTime();
  const warmupMs = Math.max(0, toNumber(settings.warmupSeconds, DEFAULT_SETTINGS.warmupSeconds)) * 1000;
  const currentDayTarget = nextTarget - 24 * 60 * 60 * 1000;

  if (now >= currentDayTarget && now <= currentDayTarget + 30 * 1000) {
    return {
      mode: "burst",
      waitMs: 0,
      nextDelayMs: Math.max(50, toNumber(settings.burstIntervalMs, DEFAULT_SETTINGS.burstIntervalMs))
    };
  }

  if (now >= nextTarget - warmupMs) {
    return {
      mode: "warmup",
      waitMs: Math.max(0, nextTarget - now),
      nextDelayMs: Math.max(50, toNumber(settings.burstIntervalMs, DEFAULT_SETTINGS.burstIntervalMs))
    };
  }

  return {
    mode: "waiting",
    waitMs: Math.max(0, nextTarget - now),
    nextDelayMs: Math.min(1000, Math.max(300, toNumber(settings.scanIntervalMs, DEFAULT_SETTINGS.scanIntervalMs)))
  };
}

function scheduleNextRun() {
  if (scanTimer) {
    window.clearTimeout(scanTimer);
  }

  const schedulerState = getSchedulerState();
  scanTimer = window.setTimeout(runAutomation, schedulerState.nextDelayMs);
}

function runAutomation() {
  const schedulerState = getSchedulerState();
  runtimeStatus.scanCount += 1;
  scheduleNextRun();

  if (!settings.enabled) {
    updateStatusMeta({
      phaseLabel: "已暂停",
      countdownText: "-",
      pageState: "未运行",
      cycleState: "未检查",
      planState: "未检查",
      buttonState: "未检查"
    });
    updateStatus("idle", "已暂停。打开插件弹窗后可重新启用。");
    return;
  }

  if (isCrowdedPage()) {
    updateStatusMeta({
      phaseLabel: "拥挤页",
      countdownText: schedulerState.mode === "waiting" ? formatDuration(schedulerState.waitMs) : "进行中",
      pageState: "人数过多",
      cycleState: "未知",
      planState: "无法判断",
      buttonState: "不可点击"
    });
    updateStatus("error", "页面已出现“当前页面人数较多”提示。不要在 10 点附近手动刷新，这种情况需要提前进入页面等待。\n如果页面恢复正常，插件会继续尝试。 ");
    return;
  }

  if (schedulerState.mode === "waiting") {
    const cycleReady = ensureCycleSelected();
    updateStatusMeta({
      phaseLabel: "等待中",
      countdownText: formatDuration(schedulerState.waitMs),
      pageState: "正常",
      cycleState: cycleReady ? "目标周期已就绪" : "未找到周期切换",
      planState: "等待抢购时间",
      buttonState: "未开始检查"
    });
    updateStatus("idle", `已进入等待模式，距离 ${settings.scheduledTime} 还有 ${formatDuration(schedulerState.waitMs)}。请保持页面打开，不要手动刷新。`);
    return;
  }

  if (shouldRunPrewarmToggle(schedulerState)) {
    if (triggerSoftRefresh(null, "prewarm-toggle")) {
      return;
    }
  }

  if (shouldThrottle()) {
    updateStatusMeta({
      phaseLabel: schedulerState.mode === "warmup" ? "冲刺预热" : "高频抢购",
      countdownText: schedulerState.mode === "warmup" ? formatDuration(schedulerState.waitMs) : "已到点",
      pageState: "正常"
    });
    return;
  }

  const phaseText = schedulerState.mode === "warmup" ? "冲刺预热" : "高频抢购";
  updateStatusMeta({
    phaseLabel: phaseText,
    countdownText: schedulerState.mode === "warmup" ? formatDuration(schedulerState.waitMs) : "已到点",
    pageState: "正常",
    planState: "扫描中",
    buttonState: "扫描中"
  });
  updateStatus("running", `${phaseText}中，正在查找 ${settings.targetCycle === "quarterly" ? "连续包季" : "目标周期"} ${settings.targetTier.toUpperCase()} 套餐...`);

  if (clickConfirmButton()) {
    lastActionAt = Date.now();
    runtimeStatus.confirmClickCount += 1;
    updateStatusMeta({
      buttonState: "已点击确认",
      planState: "已进入支付流程"
    });
    updateStatus("success", "已点击确认支付类按钮，请留意支付弹窗和最终下单结果。");
    return;
  }

  const cycleReady = ensureCycleSelected();
  updateStatusMeta({
    cycleState: cycleReady ? "目标周期已就绪" : "未找到周期切换"
  });

  const planCard = findPlanCard();
  if (!planCard) {
    updateStatusMeta({
      planState: "未找到目标套餐",
      buttonState: "无可用按钮"
    });
    updateStatus("running", "还没找到目标套餐卡片，继续监听页面变化。");
    return;
  }

  updateStatusMeta({
    planState: "已找到目标套餐"
  });

  const subscribeButton = getSubscribeButtonInCard(planCard);
  if (subscribeButton && isDisabledElement(subscribeButton)) {
    updateStatusMeta({
      buttonState: "按钮灰色"
    });
    if (triggerSoftRefresh(subscribeButton)) {
      return;
    }

    updateStatus("running", "目标按钮仍是灰色，插件会继续等待页面自己更新状态。不要手动刷新。 ");
    return;
  }

  updateStatusMeta({
    buttonState: subscribeButton ? "按钮可点击" : "未定位到按钮"
  });

  if (clickSubscribeInCard(planCard)) {
    lastActionAt = Date.now();
    runtimeStatus.subscribeClickCount += 1;
    updateStatusMeta({
      buttonState: "已点击订阅",
      planState: "已触发订阅"
    });
    updateStatus("success", "已点击目标套餐的订阅按钮，接下来会继续尝试自动确认。");
    return;
  }

  updateStatusMeta({
    buttonState: "未能点击"
  });
  updateStatus("error", "找到了疑似套餐卡片，但没有定位到订阅按钮。你可以在插件弹窗里补充按钮关键词。\n");
}

function startAutomation() {
  stopAutomation();
  installNavigationGuard();
  updateStatus("running", "插件已加载，正在初始化定时任务。");
  observer = new MutationObserver(runAutomation);
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
  runAutomation();
}

function stopAutomation() {
  if (scanTimer) {
    window.clearTimeout(scanTimer);
    scanTimer = undefined;
  }

  if (softRefreshTimer) {
    window.clearTimeout(softRefreshTimer);
    softRefreshTimer = undefined;
  }

  if (observer) {
    observer.disconnect();
    observer = undefined;
  }
}

function loadSettings() {
  chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
    settings = {
      ...DEFAULT_SETTINGS,
      ...stored,
      subscribeTexts: getTextList(stored.subscribeTexts || DEFAULT_SETTINGS.subscribeTexts),
      confirmTexts: getTextList(stored.confirmTexts || DEFAULT_SETTINGS.confirmTexts),
      crowdedTexts: getTextList(stored.crowdedTexts || DEFAULT_SETTINGS.crowdedTexts)
    };
    startAutomation();
  });
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "sync") {
    return;
  }

  Object.entries(changes).forEach(([key, value]) => {
    settings[key] = value.newValue;
  });

  settings.subscribeTexts = getTextList(settings.subscribeTexts);
  settings.confirmTexts = getTextList(settings.confirmTexts);
  settings.crowdedTexts = getTextList(settings.crowdedTexts);
  startAutomation();
});

loadSettings();