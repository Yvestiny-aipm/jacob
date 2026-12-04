import { DATA_VERSION, STORAGE_KEY } from "./config.js";

const ALLOWED_APP_NAMES = new Set(["Jacob", "盆底肌训练"]);

function cloneDefaultState() {
  return {
    consentAcceptedAt: null,
    checkins: {},
    trainingByDay: {},
    reading: {
      lastChapterId: "",
      lastSectionId: "",
      scrollOrOpenState: {}
    },
    version: DATA_VERSION
  };
}

export function isLocalDateKey(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function validateCheckins(checkins) {
  if (typeof checkins !== "object" || checkins === null || Array.isArray(checkins)) {
    throw new Error("checkins 必须是对象");
  }
  for (const [key, value] of Object.entries(checkins)) {
    if (!isLocalDateKey(key) || value !== true) {
      throw new Error("checkins 含无效日期或值");
    }
  }
}

function normalizeReading(reading) {
  if (typeof reading !== "object" || reading === null || Array.isArray(reading)) {
    return { lastChapterId: "", lastSectionId: "", scrollOrOpenState: {} };
  }
  const scrollOrOpenState = (
    typeof reading.scrollOrOpenState === "object" &&
    reading.scrollOrOpenState !== null &&
    !Array.isArray(reading.scrollOrOpenState)
  ) ? reading.scrollOrOpenState : {};
  return {
    lastChapterId: typeof reading.lastChapterId === "string" ? reading.lastChapterId : "",
    lastSectionId: typeof reading.lastSectionId === "string" ? reading.lastSectionId : "",
    scrollOrOpenState
  };
}

function normalizeTrainingByDay(trainingByDay) {
  if (typeof trainingByDay !== "object" || trainingByDay === null || Array.isArray(trainingByDay)) {
    return {};
  }
  const normalized = {};
  for (const [key, value] of Object.entries(trainingByDay)) {
    if (!isLocalDateKey(key)) continue;
    if (typeof value !== "object" || value === null || Array.isArray(value)) continue;
    const totalSec = Math.max(0, Math.floor(Number(value.totalSec) || 0));
    const fullSets = Math.max(0, Math.floor(Number(value.fullSets) || 0));
    normalized[key] = { totalSec, fullSets };
  }
  return normalized;
}

export function validateImportedPayload(payload) {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    throw new Error("导入数据必须是对象");
  }
  if (!ALLOWED_APP_NAMES.has(payload.app)) {
    throw new Error("app 字段无效");
  }
  if (!Number.isInteger(payload.version) || payload.version < 1) {
    throw new Error("version 字段无效");
  }
  validateCheckins(payload.checkins || {});
  const reading = normalizeReading(payload.reading || {});
  if (payload.consentAcceptedAt !== null && typeof payload.consentAcceptedAt !== "string") {
    throw new Error("consentAcceptedAt 字段无效");
  }
  return {
    consentAcceptedAt: payload.consentAcceptedAt || null,
    checkins: { ...(payload.checkins || {}) },
    trainingByDay: normalizeTrainingByDay(payload.trainingByDay),
    reading,
    version: DATA_VERSION
  };
}

export function loadState() {
  const empty = cloneDefaultState();
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return empty;

  try {
    const parsed = JSON.parse(raw);
    const checkins = parsed.checkins && typeof parsed.checkins === "object" ? parsed.checkins : {};
    validateCheckins(checkins);
    return {
      consentAcceptedAt: typeof parsed.consentAcceptedAt === "string" ? parsed.consentAcceptedAt : null,
      checkins: { ...checkins },
      trainingByDay: normalizeTrainingByDay(parsed.trainingByDay),
      reading: normalizeReading(parsed.reading),
      version: DATA_VERSION
    };
  } catch (_error) {
    return empty;
  }
}

export function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function exportState(state) {
  return {
    app: "Jacob",
    version: DATA_VERSION,
    exportedAt: new Date().toISOString(),
    consentAcceptedAt: state.consentAcceptedAt,
    checkins: { ...state.checkins },
    trainingByDay: normalizeTrainingByDay(state.trainingByDay),
    reading: state.reading
  };
}

export function importStateFromPayload(payload) {
  const nextState = validateImportedPayload(payload);
  saveState(nextState);
  return nextState;
}

export function clearState() {
  localStorage.removeItem(STORAGE_KEY);
  return cloneDefaultState();
}
