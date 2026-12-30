/**
 * What is read out of Discord about a server: at which address, and what of the answer is given on. The addresses of the
 * web (server-utils/routes) answer with these views, and the features that read (core/reads.mjs) are made from them, so
 * nothing that is left out here, like the secret of a webhook, can come out on the other way. A view is what the web
 * answers, to the letter.
 */
const CDN = 'https://cdn.discordapp.com';
const query = (asked) => new URLSearchParams(Object.entries(asked).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])).toString();

/** Addresses, below https://discord.com/api/v10. */
export const AT = {
  server: (/** @type {string} */ g) => `/guilds/${g}`,
  serverCounted: (/** @type {string} */ g) => `/guilds/${g}?with_counts=true`,
  channels: (/** @type {string} */ g) => `/guilds/${g}/channels`,
  channel: (/** @type {string} */ c) => `/channels/${c}`,
  inThread: (/** @type {string} */ thread, /** @type {string} */ u) => `/channels/${thread}/thread-members/${u}`,
  roles: (/** @type {string} */ g) => `/guilds/${g}/roles`,
  member: (/** @type {string} */ g, /** @type {string} */ u) => `/guilds/${g}/members/${u}`,
  bans: (/** @type {string} */ g, /** @type {{ limit: number, after?: string }} */ asked) => `/guilds/${g}/bans?${query(asked)}`,
  rules: (/** @type {string} */ g) => `/guilds/${g}/auto-moderation/rules`,
  welcome: (/** @type {string} */ g) => `/guilds/${g}/welcome-screen`,
  onboarding: (/** @type {string} */ g) => `/guilds/${g}/onboarding`,
  widget: (/** @type {string} */ g) => `/guilds/${g}/widget`,
  invites: (/** @type {string} */ g) => `/guilds/${g}/invites`,
  webhooks: (/** @type {string} */ g) => `/guilds/${g}/webhooks`,
  events: (/** @type {string} */ g) => `/guilds/${g}/scheduled-events`,
  /** With how many are interested; the web does not ask for it. */
  eventsCounted: (/** @type {string} */ g) => `/guilds/${g}/scheduled-events?with_user_count=true`,
  emojis: (/** @type {string} */ g) => `/guilds/${g}/emojis`,
  audit: (/** @type {string} */ g, /** @type {{ limit: number, user_id?: string, action_type?: string | number, before?: string }} */ asked) => `/guilds/${g}/audit-logs?${query(asked)}`,
};

/** @param {any} guild @param {string} id */
export const settingsView = (guild, id) => ({
  name: guild.name,
  icon: guild.icon ? `${CDN}/icons/${id}/${guild.icon}.png` : null,
  banner: guild.banner ? `${CDN}/banners/${id}/${guild.banner}.png?size=1024` : null,
  splash: guild.splash ? `${CDN}/splashes/${id}/${guild.splash}.png` : null,
  description: guild.description,
  verificationLevel: guild.verification_level,
  explicitContentFilter: guild.explicit_content_filter,
  mfaLevel: guild.mfa_level,
  defaultMessageNotifications: guild.default_message_notifications,
  systemChannelId: guild.system_channel_id,
  systemChannelFlags: guild.system_channel_flags,
  afkChannelId: guild.afk_channel_id,
  afkTimeout: guild.afk_timeout,
  rulesChannelId: guild.rules_channel_id,
  publicUpdatesChannelId: guild.public_updates_channel_id,
  preferredLocale: guild.preferred_locale,
  premiumTier: guild.premium_tier,
  premiumSubscriptionCount: guild.premium_subscription_count,
  features: Array.isArray(guild.features) ? guild.features : [],
  vanityURLCode: guild.vanity_url_code ?? null,
});

/** The server with its numbers, asked for with `serverCounted`. @param {any} guild @param {string} id */
export const countsView = (guild, id) => ({
  id: guild.id,
  name: guild.name,
  icon: guild.icon ? `${CDN}/icons/${id}/${guild.icon}.png` : null,
  memberCount: guild.approximate_member_count,
  onlineCount: guild.approximate_presence_count,
  boostLevel: guild.premium_tier,
  boostCount: guild.premium_subscription_count,
  channelCount: 0,
  roleCount: 0,
});

/** @param {any} m */
export const memberView = (m) => ({ id: m.user.id, username: m.user.username, globalName: m.user.global_name ?? null, nick: m.nick ?? null, roleIds: m.roles || [], bot: !!m.user.bot, timeoutUntil: m.communication_disabled_until ?? null });

/** @param {any} b */
export const banView = (b) => ({
  id: b.user.id,
  username: b.user.username,
  discriminator: b.user.discriminator || '0',
  avatar: b.user.avatar ? `${CDN}/avatars/${b.user.id}/${b.user.avatar}.png` : null,
  reason: b.reason,
});

/** Only the fields that are known: what Discord adds later does not come along. @param {any} r */
export const ruleView = (r) => r && ({
  id: r.id,
  guild_id: r.guild_id,
  name: r.name,
  creator_id: r.creator_id,
  event_type: r.event_type,
  trigger_type: r.trigger_type,
  trigger_metadata: r.trigger_metadata,
  actions: r.actions,
  enabled: r.enabled,
  exempt_roles: r.exempt_roles,
  exempt_channels: r.exempt_channels,
});

/** @param {any} w */
export const widgetView = (w) => ({ enabled: w.enabled, channelId: w.channel_id });

/** Without whom or what the invite was made for. @param {any} inv */
export const inviteView = (inv) => ({
  code: inv.code,
  channel: inv.channel ? { id: inv.channel.id, name: inv.channel.name, type: inv.channel.type } : null,
  inviter: inv.inviter ? {
    id: inv.inviter.id,
    username: inv.inviter.username,
    global_name: inv.inviter.global_name,
    avatar: inv.inviter.avatar,
  } : null,
  uses: inv.uses,
  max_uses: inv.max_uses,
  max_age: inv.max_age,
  temporary: inv.temporary,
  created_at: inv.created_at,
  expires_at: inv.expires_at,
});

/** SECURITY: never the token or the address: whoever has one of them can write into the channel. @param {any} wh */
export const webhookView = (wh) => ({
  id: wh.id,
  name: wh.name,
  channelId: wh.channel_id,
  avatarUrl: wh.avatar ? `${CDN}/avatars/${wh.id}/${wh.avatar}.png` : null,
});

/** @param {any} e */
export const eventView = (e) => ({
  id: e.id,
  name: e.name,
  description: e.description,
  startTime: e.scheduled_start_time,
  endTime: e.scheduled_end_time,
  status: ['SCHEDULED', 'ACTIVE', 'COMPLETED', 'CANCELED'][e.status - 1] || 'SCHEDULED',
  entityType: ['STAGE_INSTANCE', 'VOICE', 'EXTERNAL'][e.entity_type - 1] || 'VOICE',
  channelId: e.channel_id,
  location: e.entity_metadata?.location,
  creatorId: e.creator_id,
  userCount: e.user_count,
});

/** @param {any} e */
export const emojiView = (e) => ({
  id: e.id,
  name: e.name,
  url: `${CDN}/emojis/${e.id}.${e.animated ? 'gif' : 'png'}`,
  animated: e.animated,
  available: e.available,
  creatorId: e.user?.id,
});

/** @param {any} data */
export const auditView = (data) => ({
  audit_log_entries: Array.isArray(data.audit_log_entries) ? data.audit_log_entries.map((e) => ({
    id: e.id,
    user_id: e.user_id,
    action_type: e.action_type,
    target_id: e.target_id,
    changes: e.changes,
    reason: e.reason,
    options: e.options,
  })) : [],
  users: Array.isArray(data.users) ? data.users.map((u) => ({
    id: u.id,
    username: u.username,
    global_name: u.global_name,
    discriminator: u.discriminator,
    avatar: u.avatar,
  })) : [],
  webhooks: Array.isArray(data.webhooks) ? data.webhooks.map((w) => ({
    id: w.id,
    name: w.name,
    channel_id: w.channel_id,
    type: w.type,
  })) : [],
});

/** Where a person opens the bot into a server: into one he chooses there, or into this one. @param {string} clientId */
export const inviteAny = (clientId) => `https://discord.com/api/v10/oauth2/authorize?client_id=${clientId}&scope=bot&permissions=8`;
/** @param {string} clientId @param {string} guildId */
export const inviteInto = (clientId, guildId) => `https://discord.com/oauth2/authorize?client_id=${clientId}&permissions=8&scope=bot&guild_id=${guildId}&disable_guild_select=true`;
