export const APP_NAME = "Jacob";

export const STORAGE_KEY = "pelvic-app-data";
export const DATA_VERSION = 1;

export const DISCLAIMER_TEXT = "内容整理自公开资料和个人经验，不构成医疗建议，有不适请咨询医生";
export const TIMER_PACE_NOTE = "不必追求时间长，不适请立即停止";

export const SAFETY_LINES = [
  "糖尿病、50 岁以上、心血管或生殖器相关疾病，请先咨询医生",
  "出现淤点、疼痛、肿胀、麻木，请立即停止并就医"
];

export const ROUTES = {
  CONSENT: "/consent",
  HOME: "/home",
  TRAIN: "/train",
  CALENDAR: "/calendar",
  CONTENT: "/content",
  SETTINGS: "/settings"
};

export const NAV_ITEMS = [
  { route: ROUTES.HOME, label: "今日" },
  { route: ROUTES.CONTENT, label: "内容" },
  { route: ROUTES.CALENDAR, label: "打卡" },
  { route: ROUTES.SETTINGS, label: "设置" }
];
