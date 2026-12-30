export type PremiumTier = 0 | 1 | 2 | 3;
export declare const BITRATE_KBPS_BY_TIER: Record<PremiumTier, number[]>;
export declare const BITRATE_BPS_BY_TIER: Record<PremiumTier, number[]>;
export declare const USER_LIMIT_MAX: {
    readonly voice: 99;
    readonly stage: 10000;
};
export declare const EMOJI_SLOTS_BY_TIER: Record<PremiumTier, number>;
export declare const STICKER_SLOTS_BY_TIER: Record<PremiumTier, number>;
export declare const SOUNDBOARD_SLOTS_BY_TIER: Record<PremiumTier, number>;
export declare const UPLOAD_LIMIT_MB_BY_TIER: Record<PremiumTier, number>;
export declare const BOOSTS_REQUIRED_FOR_TIER: Record<PremiumTier, number>;
export declare const FEATURE_MIN_TIER: {
    readonly vanityURL: 3;
    readonly animatedBanner: 3;
    readonly banner: 2;
    readonly splash: 1;
    readonly animatedIcon: 1;
    readonly roleIcon: 2;
    readonly stream1080p60: 2;
    readonly streamSourceQuality: 3;
};
export declare function canUseFeature(tier: PremiumTier, feature: keyof typeof FEATURE_MIN_TIER): boolean;
export declare const BOOSTS_FOR_PERK: {
    readonly enhancedRoleStyles: 3;
    readonly serverTag: 3;
};
export declare const AUTOMOD_RULES_MAX = 6;
export declare const AUTOMOD_KEYWORDS_PER_RULE = 1000;
export declare const AUTOMOD_KEYWORD_MAX_LENGTH = 60;
export declare const AUTOMOD_REGEX_PER_RULE = 10;
export declare const AUTOMOD_REGEX_MAX_LENGTH = 260;
export declare const AUTOMOD_ALLOW_LIST_MAX = 100;
export declare const SYSTEM_CHANNEL_FLAGS: {
    readonly SUPPRESS_JOIN_NOTIFICATIONS: number;
    readonly SUPPRESS_PREMIUM_SUBSCRIPTIONS: number;
    readonly SUPPRESS_GUILD_REMINDER_NOTIFICATIONS: number;
    readonly SUPPRESS_JOIN_NOTIFICATION_REPLIES: number;
    readonly SUPPRESS_ROLE_SUBSCRIPTION_PURCHASE_NOTIFICATIONS: number;
    readonly SUPPRESS_ROLE_SUBSCRIPTION_PURCHASE_NOTIFICATION_REPLIES: number;
};
