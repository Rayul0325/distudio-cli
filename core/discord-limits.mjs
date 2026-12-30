// Discord 공식 spec에 따른 부스트/타입별 한도 매트릭스.
// 단일 source of truth — UI/sync 모두 여기서 import.

// 음성/스테이지 비트레이트 (kbps). 부스트 티어로 상한이 동적 증가.
export const BITRATE_KBPS_BY_TIER = {
  0: [8, 16, 32, 64, 96],
  1: [8, 16, 32, 64, 96, 128],
  2: [8, 16, 32, 64, 96, 128, 256],
  3: [8, 16, 32, 64, 96, 128, 256, 384],
};

// bps 버전 (Discord API는 bps 사용)
export const BITRATE_BPS_BY_TIER = {
  0: [8000, 16000, 32000, 64000, 96000],
  1: [8000, 16000, 32000, 64000, 96000, 128000],
  2: [8000, 16000, 32000, 64000, 96000, 128000, 256000],
  3: [8000, 16000, 32000, 64000, 96000, 128000, 256000, 384000],
};

// 사용자 수 제한 (voice = 0~99, stage 청중 = 0~10000)
export const USER_LIMIT_MAX = { voice: 99, stage: 10000 };

// 이모지 슬롯 (일반/애니메이션 각각). T0=50, T1=+50, T2=+100, T3=+150 → 50/100/150/250 (Discord 2023 개편 후)
export const EMOJI_SLOTS_BY_TIER = { 0: 50, 1: 100, 2: 150, 3: 250 };

// 스티커 슬롯
export const STICKER_SLOTS_BY_TIER = { 0: 5, 1: 15, 2: 30, 3: 60 };

// 사운드보드 슬롯
export const SOUNDBOARD_SLOTS_BY_TIER = { 0: 8, 1: 24, 2: 36, 3: 48 };

// 파일 업로드 (MB). Discord raised the free limit 10 -> 20 MB in 2026-09; Level 1
// adds nothing, Level 2/3 stay 50/100 (support 33694251638295, 25444343291031).
export const UPLOAD_LIMIT_MB_BY_TIER = { 0: 20, 1: 20, 2: 50, 3: 100 };

// 부스트 필요 수치 (T0→T1 = 2, T1→T2 = 7, T2→T3 = 14)
export const BOOSTS_REQUIRED_FOR_TIER = { 0: 0, 1: 2, 2: 7, 3: 14 };

// 기능별 최소 Tier
export const FEATURE_MIN_TIER = {
  vanityURL: 3,
  animatedBanner: 3,
  banner: 2,
  splash: 1,
  animatedIcon: 1,
  roleIcon: 2,
  stream1080p60: 2,
  streamSourceQuality: 3,
};

export function canUseFeature(tier, feature) {
  return tier >= FEATURE_MIN_TIER[feature];
}

// Perks unlocked by boost COUNT, independent of level (Discord, 2025-06).
export const BOOSTS_FOR_PERK = { enhancedRoleStyles: 3, serverTag: 3 };

// AutoMod 한도 (Discord 공식)
export const AUTOMOD_RULES_MAX = 6;
export const AUTOMOD_KEYWORDS_PER_RULE = 1000;
export const AUTOMOD_KEYWORD_MAX_LENGTH = 60;
export const AUTOMOD_REGEX_PER_RULE = 10;
export const AUTOMOD_REGEX_MAX_LENGTH = 260;
export const AUTOMOD_ALLOW_LIST_MAX = 100;

// system_channel_flags 비트마스크 (Discord 공식)
export const SYSTEM_CHANNEL_FLAGS = {
  SUPPRESS_JOIN_NOTIFICATIONS: 1 << 0,
  SUPPRESS_PREMIUM_SUBSCRIPTIONS: 1 << 1,
  SUPPRESS_GUILD_REMINDER_NOTIFICATIONS: 1 << 2,
  SUPPRESS_JOIN_NOTIFICATION_REPLIES: 1 << 3,
  SUPPRESS_ROLE_SUBSCRIPTION_PURCHASE_NOTIFICATIONS: 1 << 4,
  SUPPRESS_ROLE_SUBSCRIPTION_PURCHASE_NOTIFICATION_REPLIES: 1 << 5,
};
