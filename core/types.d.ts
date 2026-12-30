// The shapes the rules of core work on. types.ts of the web hands on the first part; there is no second definition of those.

export type ChannelType = 'text' | 'voice' | 'announcement' | 'category' | 'forum' | 'stage' | 'media';

export interface Role {
  id: string;
  name: string;
  color: string; // Hex color (primary)
  // Enhanced Role Styles: secondary = gradient, tertiary = holographic. null = solid.
  // Absent on roles from older drafts; sync then keeps the role's current colors.
  secondaryColor?: string | null;
  tertiaryColor?: string | null;
  hoist: boolean; // Display separately
  mentionable: boolean;
  permissions: string[]; // List of permission keys
  position: number;
  /** How many people hold it now, bots not counted; null when that is not known. Only on roles read from a server. */
  people?: number | null;
  managed?: boolean; // True for bot/integration/boost roles — not user-editable
  tags?: {
    bot_id?: string;
    integration_id?: string;
    premium_subscriber?: null;
    subscription_listing_id?: string;
    available_for_purchase?: null;
    guild_connections?: null;
  };
  unicodeEmoji?: string | null; // Tier 2+ servers
  iconUrl?: string | null; // Tier 2+ servers (read-only — upload via separate endpoint)
}

export interface PermissionOverwrite {
  id: string; // role id or user id ('everyone' for default)
  type: 'role' | 'member';
  allow: string[]; // Permission keys allowed
  deny: string[]; // Permission keys denied
}

// --- Bot Feature Types ---
export type BotFeatureType =
  | 'stats_user' | 'stats_bot' | 'stats_total'
  | 'log'
  | 'voice_gen'
  | 'level'
  | 'verify'
  | 'attendance'
  | 'tts'
  | 'music'
  | 'filter'
  | 'autorole'
  | 'ticket'
  | 'reaction_role'
  | 'economy'
  | 'youtube'
  | 'custom_commands';

export interface BotFeature {
  type: BotFeatureType;
  config: Record<string, any>; // Flexible config storage
  isEnabled: boolean;
}

export interface Channel {
  id: string;
  name: string;
  originalName?: string; // For decorations: stores the name without prefixes/suffixes
  originalCategoryName?: string; // category rename tracking
  type: ChannelType;
  parentId?: string; // If null, it's a category or top-level channel
  position: number;
  
  // Advanced Permissions (Overwrites)
  permissionOverwrites?: PermissionOverwrite[];
  isSynced?: boolean; // Indicates if permissions are synced with the parent category
  
  // Deprecated simple permissions (kept for backward compatibility if needed)
  permissions?: {
    view: boolean;
    send: boolean;
  };

  locked?: boolean; // Private channel shortcut
  topic?: string;
  
  // Advanced Discord Features
  nsfw?: boolean; // Age-Restricted
  rateLimitPerUser?: number; // Slowmode in seconds
  bitrate?: number; // Voice bitrate (bps)
  userLimit?: number; // Voice user limit (0 = infinite)
  rtcRegion?: string | null; // Voice region override
  videoQualityMode?: 'auto' | 'full'; // Voice video quality

  // Forum / Media advanced
  defaultAutoArchiveDuration?: 60 | 1440 | 4320 | 10080; // minutes (1h/24h/3d/7d)
  defaultThreadRateLimitPerUser?: number; // slowmode for newly-created threads in this channel
  defaultSortOrder?: 0 | 1; // 0=Latest Activity, 1=Creation Date
  defaultForumLayout?: 0 | 1 | 2; // 0=Default, 1=List View, 2=Gallery View
  defaultReactionEmoji?: { emoji_id?: string | null; emoji_name?: string | null } | null;
  availableTags?: ForumTag[];

  // --- Bot Integration ---
  botFeatures?: BotFeature[];
}

export interface ForumTag {
  id: string;
  name: string;
  moderated?: boolean;
  emoji_id?: string | null;
  emoji_name?: string | null;
}

// --- What a template holds ---
export interface TemplateRole { id: string; name: string; color: string; permissions: string[]; hoist: boolean; mentionable: boolean; managed?: boolean }
export interface TemplateChannel { id: string; name: string; type: ChannelType; parentId?: string | null; permissionOverwrites?: PermissionOverwrite[]; [more: string]: unknown }
export interface ServerTemplate { channels: TemplateChannel[]; roles: TemplateRole[] }

// --- Who asks for a change ---
export interface Standing { id: string; isOwner: boolean; permissions: readonly string[]; top: { id: string; position: number } | null; roles?: readonly string[] }

/** GET /permissions-context: what the bot and the person asking may do in this server. */
export interface PermissionsContext {
  /** The bot and the person asking, as the shared rule (utils/standing.mjs) wants them. */
  bot: Standing;
  me: Standing;
  ownerId: string;
}
