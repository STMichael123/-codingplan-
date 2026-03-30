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

const form = {
  enabled: document.querySelector("#enabled"),
  autoConfirm: document.querySelector("#autoConfirm"),
  scheduleEnabled: document.querySelector("#scheduleEnabled"),
  guardEnabled: document.querySelector("#guardEnabled"),
  scheduledTime: document.querySelector("#scheduledTime"),
  guardBeforeSeconds: document.querySelector("#guardBeforeSeconds"),
  guardAfterSeconds: document.querySelector("#guardAfterSeconds"),
  softRefreshEnabled: document.querySelector("#softRefreshEnabled"),
  softRefreshCooldownMs: document.querySelector("#softRefreshCooldownMs"),
  prewarmToggleEnabled: document.querySelector("#prewarmToggleEnabled"),
  prewarmLeadSeconds: document.querySelector("#prewarmLeadSeconds"),
  warmupSeconds: document.querySelector("#warmupSeconds"),
  burstIntervalMs: document.querySelector("#burstIntervalMs"),
  targetTier: document.querySelector("#targetTier"),
  targetCycle: document.querySelector("#targetCycle"),
  subscribeTexts: document.querySelector("#subscribeTexts"),
  confirmTexts: document.querySelector("#confirmTexts"),
  crowdedTexts: document.querySelector("#crowdedTexts"),
  scanIntervalMs: document.querySelector("#scanIntervalMs"),
  saveButton: document.querySelector("#saveButton"),
  statusText: document.querySelector("#statusText")
};

function asTextareaValue(value) {
  return Array.isArray(value) ? value.join("\n") : String(value || "");
}

function readForm() {
  return {
    enabled: form.enabled.checked,
    autoConfirm: form.autoConfirm.checked,
    scheduleEnabled: form.scheduleEnabled.checked,
    guardEnabled: form.guardEnabled.checked,
    scheduledTime: form.scheduledTime.value || DEFAULT_SETTINGS.scheduledTime,
    guardBeforeSeconds: Number(form.guardBeforeSeconds.value) || DEFAULT_SETTINGS.guardBeforeSeconds,
    guardAfterSeconds: Number(form.guardAfterSeconds.value) || DEFAULT_SETTINGS.guardAfterSeconds,
    softRefreshEnabled: form.softRefreshEnabled.checked,
    softRefreshCooldownMs: Number(form.softRefreshCooldownMs.value) || DEFAULT_SETTINGS.softRefreshCooldownMs,
    prewarmToggleEnabled: form.prewarmToggleEnabled.checked,
    prewarmLeadSeconds: Number(form.prewarmLeadSeconds.value) || DEFAULT_SETTINGS.prewarmLeadSeconds,
    warmupSeconds: Number(form.warmupSeconds.value) || DEFAULT_SETTINGS.warmupSeconds,
    burstIntervalMs: Number(form.burstIntervalMs.value) || DEFAULT_SETTINGS.burstIntervalMs,
    targetTier: form.targetTier.value,
    targetCycle: form.targetCycle.value,
    scanIntervalMs: Number(form.scanIntervalMs.value) || DEFAULT_SETTINGS.scanIntervalMs,
    subscribeTexts: form.subscribeTexts.value
      .split(/\n|,|，/)
      .map((item) => item.trim())
      .filter(Boolean),
    confirmTexts: form.confirmTexts.value
      .split(/\n|,|，/)
      .map((item) => item.trim())
      .filter(Boolean),
    crowdedTexts: form.crowdedTexts.value
      .split(/\n|,|，/)
      .map((item) => item.trim())
      .filter(Boolean)
  };
}

function fillForm(settings) {
  form.enabled.checked = Boolean(settings.enabled);
  form.autoConfirm.checked = Boolean(settings.autoConfirm);
  form.scheduleEnabled.checked = Boolean(settings.scheduleEnabled);
  form.guardEnabled.checked = Boolean(settings.guardEnabled);
  form.scheduledTime.value = settings.scheduledTime;
  form.guardBeforeSeconds.value = settings.guardBeforeSeconds;
  form.guardAfterSeconds.value = settings.guardAfterSeconds;
  form.softRefreshEnabled.checked = Boolean(settings.softRefreshEnabled);
  form.softRefreshCooldownMs.value = settings.softRefreshCooldownMs;
  form.prewarmToggleEnabled.checked = Boolean(settings.prewarmToggleEnabled);
  form.prewarmLeadSeconds.value = settings.prewarmLeadSeconds;
  form.warmupSeconds.value = settings.warmupSeconds;
  form.burstIntervalMs.value = settings.burstIntervalMs;
  form.targetTier.value = settings.targetTier;
  form.targetCycle.value = settings.targetCycle;
  form.scanIntervalMs.value = settings.scanIntervalMs;
  form.subscribeTexts.value = asTextareaValue(settings.subscribeTexts);
  form.confirmTexts.value = asTextareaValue(settings.confirmTexts);
  form.crowdedTexts.value = asTextareaValue(settings.crowdedTexts);
}

function setStatus(message) {
  form.statusText.textContent = message;
}

chrome.storage.sync.get(DEFAULT_SETTINGS, (settings) => {
  fillForm(settings);
  setStatus("已加载当前配置。");
});

form.saveButton.addEventListener("click", () => {
  const settings = readForm();
  chrome.storage.sync.set(settings, () => {
    setStatus("配置已保存，页面中的脚本会自动更新。");
  });
});