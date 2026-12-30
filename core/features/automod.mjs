import { acting, doing, handsFor, sureOf } from '../acting.mjs';
import { refusal } from '../errors.mjs';
import { changeRule, makeRule, removeRule } from '../manage.mjs';
import { AUTOMOD_ALLOW_LIST_MAX, AUTOMOD_KEYWORDS_PER_RULE, AUTOMOD_KEYWORD_MAX_LENGTH, AUTOMOD_REGEX_MAX_LENGTH, AUTOMOD_REGEX_PER_RULE } from '../discord-limits.mjs';
import { automodList } from '../reads.mjs';
import { group } from './declare.mjs';
import { DONE, all, channel, either, flag, id, int, list, obj, one, opt, orNull, partly, role, said, server, text } from './shapes.mjs';

const rule = id('규칙 번호');
const WATCHED = { words: list(text(AUTOMOD_KEYWORD_MAX_LENGTH), AUTOMOD_KEYWORDS_PER_RULE, '거를 말. 앞뒤에 *를 붙이면 일부만 맞아도 된다'), regex: list(text(AUTOMOD_REGEX_MAX_LENGTH), AUTOMOD_REGEX_PER_RULE, '거를 모양(Rust 정규식)') };
const allow = (max) => list(text(AUTOMOD_KEYWORD_MAX_LENGTH), max, '괜찮은 말');
/** What a rule watches for and what it does, by words instead of Discord's numbers. */
export const TRIGGERS = {
  keyword: { ...partly(WATCHED), allow: opt(allow(AUTOMOD_ALLOW_LIST_MAX)) }, spam: {}, preset: { presets: list(one(['profanity', 'sexual', 'slurs']), 3, '디스코드가 만들어 둔 목록', { min: 1, unique: true }), allow: opt(allow(1000)) },
  mentions: { limit: int(1, 50, '글 하나에 부를 수 있는 수'), raid: opt(flag('몰려와 부르는 것도 막을지')) }, profile: { ...partly(WATCHED), allow: opt(allow(AUTOMOD_ALLOW_LIST_MAX)) },
};
const DOES = { block: { message: opt(text(150, '막힌 사람에게 보일 말')) }, alert: { channel: { ...channel, about: '알릴 채널' } }, timeout: { seconds: int(1, 2_419_200, '막을 시간, 초') }, quarantine: {} };
const LEFT_OUT = { exemptRoles: list(role, 20, '건드리지 않을 역할', { unique: true }), exemptChannels: list(channel, 50, '건드리지 않을 채널', { unique: true }) };

// ── in Discord's numbers ──
const TYPE = { keyword: 1, spam: 3, preset: 4, mentions: 5, profile: 6 }, PRESET = { profanity: 1, sexual: 2, slurs: 3 }, ON_MESSAGE = 1, ON_MEMBER = 2;
/** Which of Discord's kinds of rules can do what. */
const FITS = { block: [1, 3, 4, 5], alert: [1, 3, 4, 5, 6], timeout: [1, 5], quarantine: [6] };
/** What it watches for. What is not named keeps what the rule has (`had`). */
const metadata = ({ type, words, regex, allow: fine, presets, limit, raid }, had = {}) => ({
  ...had,
  ...(words && { keyword_filter: words }), ...(regex && { regex_patterns: regex }), ...(fine && { allow_list: fine }), ...(presets && { presets: presets.map((p) => PRESET[p]) }),
  ...(type === 'mentions' && { mention_total_limit: limit, ...(raid !== undefined && { mention_raid_protection_enabled: raid }) }),
});
const DO = {
  block: ({ message }) => ({ type: 1, metadata: message === undefined ? {} : { custom_message: message } }), alert: ({ channel: at }) => ({ type: 2, metadata: { channel_id: at } }),
  timeout: ({ seconds }) => ({ type: 3, metadata: { duration_seconds: seconds } }), quarantine: () => ({ type: 4, metadata: {} }),
};
const bad = (path, message) => refusal('E_BAD_PARAMS', { details: { problems: [{ path, message }] } });
const setRule = doing(async (p, handed) => {
  const hands = await handsFor(p, handed), { trigger, actions, exemptRoles, exemptChannels } = p;
  const now = p.rule === undefined ? null : await handed.ports.things.read(p.server, 'rule', p.rule);
  if (p.rule !== undefined && !now) throw refusal('E_NOT_FOUND', { message: '그런 자동 관리 규칙이 없습니다.', next: 'automod.list에서 번호를 확인하세요.' });
  if (!now) for (const k of ['name', 'trigger', 'actions']) if (p[k] === undefined) throw bad(k, '새 규칙에는 꼭 있어야 합니다.');
  if (now && !['name', 'on', 'trigger', 'actions', 'exemptRoles', 'exemptChannels'].some((k) => p[k] !== undefined)) throw bad('(전체)', '바꿀 것을 하나는 적어야 합니다.');
  if (now && trigger && TYPE[trigger.type] !== now.trigger) throw bad('trigger.type', '있는 규칙이 보는 것의 종류는 바꿀 수 없습니다. 새 규칙을 만드세요.');
  if (!now && ['keyword', 'profile'].includes(trigger.type) && !trigger.words?.length && !trigger.regex?.length) throw bad('trigger', 'words나 regex에 거를 것을 하나는 적어야 합니다.');
  const watching = trigger ? TYPE[trigger.type] : now.trigger, misfit = actions?.findIndex((a) => !FITS[a.type].includes(watching)) ?? -1;
  if (misfit >= 0) throw bad(`actions[${misfit}].type`, '이 종류의 규칙은 이 일을 할 수 없습니다. block은 글을 보는 규칙, timeout은 keyword와 mentions, quarantine은 profile에만 씁니다.');
  if (actions?.some((a) => a.type === 'timeout')) await hands.may.bot('MODERATE_MEMBERS');
  const values = {
    name: p.name, trigger_metadata: trigger && metadata(trigger, now?.watches ?? {}), actions: actions?.map((a) => DO[a.type](a)), enabled: p.on, exempt_roles: exemptRoles, exempt_channels: exemptChannels,
  };
  return now ? changeRule(hands, { rule: p.rule, values }) : makeRule(hands, { ...values, trigger_type: TYPE[trigger.type], event_type: trigger.type === 'profile' ? ON_MEMBER : ON_MESSAGE });
}, (made) => ({ rule: sureOf(made).id, on: !!made.enabled }));

export default group('automod', '자동 관리', [
  {
    name: 'automod.list', about: '자동 관리 규칙', kind: 'read', alone: true, params: { server }, web: ['GET /api/guilds/:guildId/auto-moderation/rules'], run: automodList,
    gives: {
      rules: all(obj({
        rule, name: said(100, '이름'), on: flag('켜져 있는지'), creator: orNull(id('만든 사람')), trigger: either('type', { ...TRIGGERS, other: { number: int(0, 1000, '디스코드의 번호') } }, '무엇을 보는지', { outside: true }),
        actions: list(either('type', { ...DOES, other: { number: int(0, 1000, '디스코드의 번호') } }), 10, '무엇을 하는지', { outside: true }), ...LEFT_OUT,
      }), 100, '규칙 모두'),
    },
  },
  {
    name: 'automod.set', about: '규칙 만들고 고치고 끄기', example: { name: '광고 막기', trigger: { type: 'keyword', words: ['광고*'] }, actions: [{ type: 'block' }] }, kind: 'risky', alone: true, errors: ['E_NOT_FOUND'], web: ['POST /api/guilds/:guildId/auto-moderation/rules', 'PATCH /api/guilds/:guildId/auto-moderation/rules/:ruleId'],
    params: {
      server, rule: opt({ ...rule, about: '고칠 규칙. 빼면 새로 만든다. 새 규칙에는 name, trigger, actions가 꼭 있어야 한다' }), name: opt(text(100, '이름')), on: opt(flag('켜고 끄기. 새것은 켠다')),
      trigger: opt(either('type', TRIGGERS, '무엇을 볼지. 있는 규칙의 종류는 바꿀 수 없다')), actions: opt(list(either('type', DOES), 3, '무엇을 할지', { min: 1 })), ...partly(LEFT_OUT),
    },
    gives: { rule, on: flag('켜져 있는지') }, ...setRule,
  },
  { name: 'automod.remove', about: '규칙 지우기', kind: 'risky', alone: true, params: { server, rule }, errors: ['E_NOT_FOUND'], gives: DONE, web: ['DELETE /api/guilds/:guildId/auto-moderation/rules/:ruleId'], ...acting(removeRule) },
]);
