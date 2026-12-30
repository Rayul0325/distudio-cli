/**
 * Everything that changes a server at once, without a plan: members, settings, rules, invitations, events and so on. One
 * place for the web and for an AI: what is asked of Discord, and what is looked at before.
 *
 * An act is called with the server in hand (`Hands` in core/ports.d.ts) and the values. It looks whether it can be done,
 * and says no by throwing `No`; nothing has changed then. Otherwise it gives the function that does it. So the same words
 * answer "could this be done?" before anybody is asked, and do it afterwards.
 */

/** A no in the words of the web: the HTTP status and what is sent with it, `{ error, code? }`. */
export class No extends Error {
  /** @param {number} status @param {Record<string, any>} body */
  constructor(status, body) { super(body.error); this.status = status; this.body = body; }
}
/** What could not be read before, with the words for it. `cause`: what Discord said. */
export class NotRead extends Error {
  /** @param {unknown} cause @param {string} say @param {string} code */
  constructor(cause, say, code) { super(say); this.cause = cause; this.say = say; this.code = code; }
}
const no = (status, code, error, extra = {}) => new No(status, { ...extra, error, code });
const wrong = (error, status = 400) => new No(status, { error });
/** @template T @param {() => Promise<T>} work @returns {Promise<T>} */
async function reading(work, code, say) {
  try { return await work(); } catch (e) { throw e instanceof No ? e : new NotRead(e, say, code); }
}

/** @typedef {import('./ports.d.ts').Hands} Hands */
const here = (h, rest = '') => `/guilds/${h.server}${rest}`;
const get = (h, path) => h.ask({ method: 'GET', path });

// ── members ──
const member = (h, id) => here(h, `/members/${id}`);

export async function kick(h, { member: id, reason }) {
  await h.may.member('kick', id);
  return async () => { await h.ask({ method: 'DELETE', path: member(h, id), reason }); h.forget('/members'); };
}
export async function ban(h, { member: id, reason, deleteSeconds = 0 }) {
  // Discord accepts 0..604800 (7 days); clamp so an out-of-range client value
  // doesn't bubble up as a confusing Discord 400.
  const seconds = Math.min(Math.max(0, Math.floor(Number(deleteSeconds) || 0)), 604800);
  await h.may.member('ban', id);
  return async () => { await h.ask({ method: 'PUT', path: here(h, `/bans/${id}`), body: { delete_message_seconds: seconds }, reason }); h.forget('/members'); };
}
export async function unban(h, { member: id }) {
  await h.may.member('unban', id);
  return () => h.ask({ method: 'DELETE', path: here(h, `/bans/${id}`) });
}
export async function nick(h, { member: id, nick: name }) {
  await h.may.member('nick', id);
  return () => h.ask({ method: 'PATCH', path: member(h, id), body: { nick: name || null } });
}
/** Gives when it ends. */
export async function timeout(h, { member: id, seconds }) {
  if (!seconds || seconds <= 0) throw wrong('duration (seconds) required');
  await h.may.member('timeout', id, { silencing: true });
  return async () => {
    // Discord takes 28 days at most.
    const until = new Date(h.now() + Math.min(Number(seconds), 2419200) * 1000).toISOString();
    await h.ask({ method: 'PATCH', path: member(h, id), body: { communication_disabled_until: until } });
    return until;
  };
}
export async function untimeout(h, { member: id }) {
  await h.may.member('timeout', id);
  return () => h.ask({ method: 'PATCH', path: member(h, id), body: { communication_disabled_until: null } });
}
export async function giveRole(h, { member: id, role }) {
  await h.may.member('roles', id, { roleId: role, giving: true });
  return () => h.ask({ method: 'PUT', path: member(h, `${id}/roles/${role}`), body: {} });
}
export async function takeRole(h, { member: id, role }) {
  await h.may.member('roles', id, { roleId: role });
  return () => h.ask({ method: 'DELETE', path: member(h, `${id}/roles/${role}`) });
}

// ── settings of the server ──
// Q3-2: image dataURI 검증 (Discord는 base64 data URI 또는 null 허용)
const isPicture = (v) => {
  if (v === null) return true;
  if (typeof v !== 'string') return false;
  if (!v.startsWith('data:image/')) return false;
  // size cap (~8MB base64 → ~6MB binary; Discord 한도 256KB→10MB by tier)
  return v.length <= 12 * 1024 * 1024;
};
const PICTURES = ['icon', 'banner', 'splash', 'discovery_splash'];
const CHANNELS = ['system_channel_id', 'afk_channel_id', 'rules_channel_id', 'public_updates_channel_id'];
const SETTINGS = ['description', 'verification_level', 'explicit_content_filter', 'default_message_notifications', 'system_channel_id', 'system_channel_flags', 'afk_channel_id', 'afk_timeout', 'rules_channel_id', 'public_updates_channel_id', 'preferred_locale', ...PICTURES];
// 숫자 필드 방어 검증 — Discord enum/범위 밖 값(특히 비트마스크)을 사전 차단.
// 프론트가 number/numeric-string 어느 쪽을 보내도 안전하도록 Number()로 관대하게 강제, 범위만 엄격.
const intInRange = (v, lo, hi) => { const n = typeof v === 'number' ? v : Number(v); return Number.isInteger(n) && n >= lo && n <= hi; };
const isCommunity = (g) => Array.isArray(g.features) && g.features.includes('COMMUNITY');

/** `values` with Discord's own names. `picture`: is this one? */
export async function changeSettings(h, values, { picture = isPicture } = {}) {
  for (const field of PICTURES) if (values[field] !== undefined && !picture(values[field])) throw wrong(`${field} must be a base64 data URI or null`);
  for (const [field, lo, hi] of [['verification_level', 0, 4], ['explicit_content_filter', 0, 2], ['default_message_notifications', 0, 1], ['system_channel_flags', 0, 65535]]) {
    const val = values[field];
    if (val !== undefined && val !== null && !intInRange(val, lo, hi)) throw no(400, 'guilds.settingIntRange', `${field}는 ${lo}~${hi} 정수여야 합니다.`, { field, min: lo, max: hi });
  }
  if (values.afk_timeout !== undefined && values.afk_timeout !== null && ![60, 300, 900, 1800, 3600].includes(Number(values.afk_timeout))) {
    throw no(400, 'guilds.afkTimeoutInvalid', 'afk_timeout은 60/300/900/1800/3600 중 하나여야 합니다.');
  }
  await h.may.within({ channels: CHANNELS.map((k) => values[k]) }, async () => { const g = await get(h, here(h)); return CHANNELS.map((k) => g[k]); });
  // Discord leaves these two out of "Modify Guild" and answers 200 all the same, so passing them on
  // would look like a success that changed nothing.
  if (values.mfa_level !== undefined || values.vanity_url_code !== undefined) throw no(400, 'guilds.onlyInDiscord', '이 설정은 디스코드에서만 바꿀 수 있습니다.');
  const { name } = values;
  if (name !== undefined && (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100)) throw no(400, 'guilds.nameLength', '서버 이름은 2~100자여야 합니다.');
  // R2-6: rules_channel_id / public_updates_channel_id는 COMMUNITY 활성 서버만 설정 가능
  // 미리 확인해서 친절한 400 응답
  if ((values.rules_channel_id !== undefined || values.public_updates_channel_id !== undefined) && !isCommunity(await get(h, here(h)))) {
    throw no(400, 'guilds.communityRequiredForChannels', '커뮤니티 기능이 활성화된 서버에서만 규칙/업데이트 채널을 설정할 수 있습니다.');
  }
  const body = { ...(name !== undefined && { name: name.trim() }), ...Object.fromEntries(SETTINGS.filter((k) => values[k] !== undefined).map((k) => [k, values[k]])) };
  return async () => { await h.ask({ method: 'PATCH', path: here(h), body }); h.forget(''); };
}

// ── AutoMod ──
// trigger_type: 1=KEYWORD, 3=SPAM, 4=KEYWORD_PRESET, 5=MENTION_SPAM, 6=MEMBER_PROFILE · event_type: 1=MESSAGE_SEND, 2=MEMBER_UPDATE
// action_type: 1=BLOCK_MESSAGE, 2=SEND_ALERT_MESSAGE, 3=TIMEOUT, 4=BLOCK_MEMBER_INTERACTION
// POST/PATCH body 검증. trigger_type별 필수 metadata 사전 확인.
function ruleProblem(body, { partial = false } = {}) {
  const { name, event_type, trigger_type, trigger_metadata, actions, exempt_roles, exempt_channels } = body || {};
  if (!partial) {
    if (typeof name !== 'string' || name.length < 1 || name.length > 100) return 'name은 1~100자 문자열';
    if (![1, 3, 4, 5, 6].includes(trigger_type)) return 'trigger_type은 1/3/4/5/6';
    if (event_type !== undefined && ![1, 2].includes(event_type)) return 'event_type은 1 또는 2';
    if (!Array.isArray(actions) || actions.length === 0 || actions.length > 3) return 'actions는 1~3개';
  }
  if (name !== undefined && (typeof name !== 'string' || name.length > 100)) return 'name 길이 초과';
  if (actions !== undefined) {
    if (!Array.isArray(actions)) return 'actions는 배열';
    for (const a of actions) {
      if (!a || ![1, 2, 3, 4].includes(a.type)) return 'action type은 1/2/3/4';
      if (a.type === 3 && a.metadata?.duration_seconds && a.metadata.duration_seconds > 2419200) return 'timeout 최대 28일(2419200초)';
    }
  }
  if (exempt_roles !== undefined && (!Array.isArray(exempt_roles) || exempt_roles.length > 20)) return 'exempt_roles 최대 20개';
  if (exempt_channels !== undefined && (!Array.isArray(exempt_channels) || exempt_channels.length > 50)) return 'exempt_channels 최대 50개';
  // trigger_type별 metadata 필수 필드
  const tt = trigger_type, m = trigger_metadata;
  if (tt === 1 || tt === 6) {
    if (!m || (!Array.isArray(m.keyword_filter) && !Array.isArray(m.regex_patterns))) return 'KEYWORD/MEMBER_PROFILE은 keyword_filter 또는 regex_patterns 필요';
    if (m.keyword_filter && m.keyword_filter.length > 1000) return 'keyword_filter 최대 1000개';
    if (m.regex_patterns && m.regex_patterns.length > 10) return 'regex_patterns 최대 10개';
  }
  if (tt === 4) {
    if (!m || !Array.isArray(m.presets) || m.presets.length === 0) return 'KEYWORD_PRESET은 presets 필요';
    if (!m.presets.every((p) => [1, 2, 3].includes(p))) return 'preset은 1/2/3';
  }
  if (tt === 5 && (!m || typeof m.mention_total_limit !== 'number' || m.mention_total_limit < 1 || m.mention_total_limit > 50)) return 'MENTION_SPAM은 mention_total_limit 1~50 필요';
  return null;
}
/** Channels and roles a rule speaks of: those it leaves out, and where it reports to. */
const spokenOfRule = (r) => ({ channels: [r?.exempt_channels, (r?.actions ?? []).map((a) => a?.metadata?.channel_id)], roles: [r?.exempt_roles] });
const rules = (h, id) => here(h, `/auto-moderation/rules${id === undefined ? '' : `/${id}`}`);

export async function makeRule(h, values) {
  const problem = ruleProblem(values);
  if (problem) throw wrong(problem);
  const { name, event_type = 1, trigger_type, trigger_metadata, actions, enabled = true, exempt_roles = [], exempt_channels = [] } = values;
  await h.may.within(spokenOfRule(values));
  return () => h.ask({ method: 'POST', path: rules(h), body: { name, event_type, trigger_type, trigger_metadata, actions, enabled, exempt_roles, exempt_channels } });
}
export async function changeRule(h, { rule, values }) {
  const { name, event_type, trigger_metadata, actions, enabled, exempt_roles, exempt_channels } = values || {};
  const problem = ruleProblem(values, { partial: true });
  if (problem) throw wrong(problem);
  await h.may.within(spokenOfRule(values), async () => Object.values(spokenOfRule(await get(h, rules(h, rule)))));
  return () => h.ask({ method: 'PATCH', path: rules(h, rule), body: { name, event_type, trigger_metadata, actions, enabled, exempt_roles, exempt_channels } });
}
export const removeRule = async (h, { rule }) => () => h.ask({ method: 'DELETE', path: rules(h, rule) });

// ── what somebody new sees ──
/** Only a community server has these. */
async function mustBeCommunity(h, scope) {
  if (!isCommunity(await reading(() => get(h, here(h)), 'guilds.guildInfoFailed', '길드 정보 조회 실패'))) {
    throw no(400, 'guilds.communityRequired', `${scope}은 커뮤니티 기능이 활성화된 서버에서만 사용할 수 있습니다.`, { scope });
  }
}
export async function changeWelcomeScreen(h, values) {
  await mustBeCommunity(h, 'Welcome Screen');
  const { enabled, description, welcome_channels } = values || {}, path = here(h, '/welcome-screen');
  const channelsOf = (w) => (Array.isArray(w?.welcome_channels) ? w.welcome_channels : []).map((c) => c?.channel_id);
  await h.may.within({ channels: channelsOf(values) }, async () => channelsOf(await get(h, path)));
  return () => h.ask({ method: 'PATCH', path, body: { enabled, description, welcome_channels } });
}

/** Ids Discord makes itself. A question or an answer that is new has none yet, but the API still asks for one: `newId` gives it. */
const isSnowflake = (v) => typeof v === 'string' && /^\d{15,20}$/.test(v);
/** What GET gives and what PUT takes differ: PUT wants the emoji in three flat fields, and drops it otherwise. */
export const promptsForDiscord = (prompts, newId) => prompts.map((p) => ({
  id: isSnowflake(p.id) ? p.id : newId(),
  type: p.type,
  title: p.title,
  single_select: p.single_select,
  required: p.required,
  in_onboarding: p.in_onboarding,
  options: p.options.map((o) => ({
    ...(isSnowflake(o.id) && { id: o.id }),
    title: o.title,
    description: o.description || null,
    channel_ids: o.channel_ids || [],
    role_ids: o.role_ids || [],
    emoji_id: o.emoji?.id ?? o.emoji_id ?? null,
    emoji_name: o.emoji?.name ?? o.emoji_name ?? null,
    emoji_animated: o.emoji?.animated ?? o.emoji_animated ?? false,
  })),
}));
export async function changeOnboarding(h, values) {
  await mustBeCommunity(h, 'Onboarding');
  const { prompts, default_channel_ids, enabled, mode } = values || {}, path = here(h, '/onboarding');
  // R2-6: prompts/default_channel_ids 기본 구조 검증
  if (prompts !== undefined && !Array.isArray(prompts)) throw no(400, 'guilds.promptsNotArray', 'prompts는 배열');
  for (const p of prompts || []) {
    if (!p || typeof p.title !== 'string' || !Array.isArray(p.options)) throw no(400, 'guilds.promptInvalid', 'prompt에는 title(string)과 options(array)가 필요합니다.');
    // Only the lower end: a question made in Discord may have more answers than this site offers, and
    // refusing it here would also refuse every other change of the onboarding.
    if (p.options.length < 1) throw no(400, 'guilds.promptOptionCount', '질문마다 답이 하나 이상 있어야 합니다.');
  }
  if (default_channel_ids !== undefined && !Array.isArray(default_channel_ids)) throw no(400, 'guilds.defaultChannelsNotArray', 'default_channel_ids는 배열');
  if (mode !== undefined && ![0, 1].includes(mode)) throw no(400, 'guilds.modeInvalid', 'mode는 0 또는 1');
  const answers = (o) => (o?.prompts ?? []).flatMap((p) => p.options ?? []);
  const speaksOf = (o) => ({ channels: [o?.default_channel_ids, answers(o).map((a) => a?.channel_ids)], roles: answers(o).map((a) => a?.role_ids) });
  let known;
  const before = async () => (known ??= speaksOf(await get(h, path)));
  await h.may.within(speaksOf(values), async () => Object.values(await before()));
  // An answer gives its roles to whoever picks it, so a role that is new here must be one this person may give.
  const roleIds = [...new Set(speaksOf(values).roles.flat(2).filter(Boolean))];
  if (roleIds.length > 0) {
    const had = new Set((await reading(before, 'guilds.onboardingLoadFailed', 'Onboarding 조회 실패')).roles.flat(2));
    await h.may.handsOut({ roleIds: roleIds.filter((id) => !had.has(id)) }, {});
  }
  return () => h.ask({ method: 'PUT', path, body: { prompts: prompts && promptsForDiscord(prompts, h.newId), default_channel_ids, enabled, mode } });
}
export async function changeWidget(h, { enabled, channel_id }) {
  const path = here(h, '/widget');
  await h.may.within({ channels: [channel_id] }, async () => [(await get(h, path)).channel_id]);
  await h.may.permission('MANAGE_GUILD');
  return () => h.ask({ method: 'PATCH', path, body: { enabled, channel_id } });
}

// ── invitations and webhooks. A channel is handed over as whoever calls has it: only `h.may` looks into it. ──
export async function makeInvite(h, { channel, channelId, max_age = 86400, max_uses = 0, temporary = false, unique = true }) {
  await h.may.permission('CREATE_INSTANT_INVITE', { channel });
  return () => h.ask({ method: 'POST', path: `/channels/${channelId}/invites`, body: { max_age, max_uses, temporary, unique } });
}
export async function removeInvite(h, { code }) {
  // post-review C: Discord vanity URL은 2~30자, 일반 invite도 길어질 수 있어 32자까지 허용
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(code)) throw wrong('invalid invite code');
  // SECURITY: confirm the code belongs to this server before deleting. Without this,
  // an admin of one guild could revoke invites of any other guild the bot is in.
  const all = await get(h, here(h, '/invites')), invite = Array.isArray(all) ? all.find((i) => i.code === code) : undefined;
  if (!invite) throw wrong('invite not found in this guild', 404);
  await h.may.permission('MANAGE_GUILD', { channel: h.channel(invite.channel?.id), inPlace: 'MANAGE_CHANNELS' });
  return () => h.ask({ method: 'DELETE', path: `/invites/${code}` });
}
/** Gives what Discord says of it, with the secret address: that goes to a person who waits for it and nowhere else. */
export async function makeWebhook(h, { channel, channelId, name }) {
  await h.may.permission('MANAGE_WEBHOOKS', { channel });
  return () => h.ask({ method: 'POST', path: `/channels/${channelId}/webhooks`, body: { name: name || 'New Webhook' } });
}
/** `found`: the webhook as Discord has it, of this very server. */
export async function removeWebhook(h, { webhook, found }) {
  await h.may.permission('MANAGE_WEBHOOKS', { channel: h.channel(found.channel_id) });
  return () => h.ask({ method: 'DELETE', path: `/webhooks/${webhook}` });
}
export const readWebhook = (h, { webhook }) => get(h, `/webhooks/${webhook}`);

// ── events and emojis ──
const event = (h, id) => here(h, `/scheduled-events/${id}`);
/** One's own event needs only the permission to make one. (What was made here was made by the bot, so it is nobody's own.) */
const ownEvent = (h, id) => ({ own: { permission: 'CREATE_EVENTS', maker: async () => (await get(h, event(h, id))).creator_id } });

export async function makeEvent(h, { name, description, scheduled_start_time, scheduled_end_time, channel_id, entity_type, entity_metadata }) {
  await h.may.within({ channels: [channel_id] });
  await h.may.permission('CREATE_EVENTS', { channel: channel_id && h.channel(String(channel_id)) });
  // entity_type: 1=STAGE_INSTANCE, 2=VOICE, 3=EXTERNAL · privacy_level 2: GUILD_ONLY
  const body = { name, privacy_level: 2, scheduled_start_time, entity_type: entity_type || 2 };
  if (description) body.description = description;
  if (scheduled_end_time) body.scheduled_end_time = scheduled_end_time;
  if (channel_id) body.channel_id = channel_id;
  if (entity_metadata) body.entity_metadata = entity_metadata;
  return () => h.ask({ method: 'POST', path: here(h, '/scheduled-events'), body });
}
export async function changeEvent(h, { event: id, values }) {
  await h.may.within({ channels: [values.channel_id] });
  await h.may.permission('MANAGE_EVENTS', ownEvent(h, id));
  return () => h.ask({ method: 'PATCH', path: event(h, id), body: values });
}
export async function removeEvent(h, { event: id }) {
  await h.may.permission('MANAGE_EVENTS', ownEvent(h, id));
  return () => h.ask({ method: 'DELETE', path: event(h, id) });
}

export async function removeEmoji(h, { emoji }) {
  const path = here(h, `/emojis/${emoji}`);
  await h.may.permission('MANAGE_GUILD_EXPRESSIONS', { own: { permission: 'CREATE_GUILD_EXPRESSIONS', maker: async () => (await get(h, path)).user?.id } });
  return () => h.ask({ method: 'DELETE', path });
}
/** `image`: a function that gives the picture as a data address. It is asked for once the person may. */
export async function makeEmoji(h, { name, image }) {
  if (!/^[A-Za-z0-9_]{2,32}$/.test(name)) throw no(400, 'guilds.emojiNameInvalid', '이모지 이름은 영문, 숫자, 밑줄로 2~32자여야 합니다.');
  await h.may.permission('CREATE_GUILD_EXPRESSIONS');
  return async () => { const e = await h.ask({ method: 'POST', path: here(h, '/emojis'), body: { name, image: image() } }); h.forget('/emojis'); return e; };
}

const NAMELESS = 'URL 또는 이름이 없습니다.';
/**
 * Several at once, from addresses: one that fails does not stop the others. The files are fetched by `h.file`, which goes
 * to no address inside of a network.
 *   gives { results, each }: `results` as the web answers, `each` for every item in its order { name, made } or { name, error, why }
 */
const several = (add) => async (h, items) => {
  await h.may.permission('CREATE_GUILD_EXPRESSIONS');
  return async () => {
    const results = { success: 0, ...(add.skips && { skipped: 0 }), failed: 0, errors: [] }, each = [];
    for (const item of items) {
      if (add.skips?.(item)) { results.skipped++; continue; }
      if (add.needsName && (!item?.url || !item.name)) {
        results.failed++;
        results.errors.push({ name: item?.name || 'unknown', error: NAMELESS });
        each.push({ name: item?.name, error: NAMELESS });
        continue;
      }
      try {
        each.push({ name: item.name, made: await add.send(h, item) });
        results.success++;
      } catch (error) {
        const why = error.response?.data?.message || error.message;
        results.failed++;
        results.errors.push({ name: item.name, error: why });
        each.push({ name: item.name, error: why, why: error });
      }
    }
    return { results, each };
  };
};
const asData = ({ body, type }) => `data:${type};base64,${body.toString('base64')}`;
export const makeEmojis = several({
  needsName: true,
  async send(h, { url, name }) { const image = asData(await h.file(url)); return h.ask({ method: 'POST', path: here(h, '/emojis'), body: { name: name.replace(/[^a-zA-Z0-9_]/g, '_').substring(0, 32), image } }); },
});
export const makeStickers = several({
  needsName: true,
  async send(h, { url, name, description, tags }) {
    const { body, type } = await h.file(url);
    // Discord 스티커 API는 multipart 필요
    return h.ask({
      method: 'POST', path: here(h, '/stickers'), form: {
        fields: { name: name.substring(0, 30), description: (description || name).substring(0, 100), tags: (Array.isArray(tags) ? tags : []).join(',').substring(0, 200) || name },
        file: { body, filename: `${name}.${type.includes('svg') ? 'png' : type.split('/')[1] || 'png'}`, contentType: type },
      },
    });
  },
});
export const makeSounds = several({
  skips: (sound) => !sound?.url,
  async send(h, { url, name, volume, emoji }) {
    const sound = asData(await h.file(url, { timeout: 15_000, kind: 'audio', fallbackType: 'audio/ogg' }));
    return h.ask({ method: 'POST', path: here(h, '/soundboard-sounds'), body: { name: (name || 'Sound').substring(0, 32), sound, volume: volume || 1.0, emoji_name: emoji || undefined } });
  },
});
