import { doing, during, handsFor, mustBeJudged, nowFor } from '../acting.mjs';
import { allThatComes } from '../bot-places.mjs';
import { comesByAnswer } from '../confirm.mjs';
import { refusal } from '../errors.mjs';
import { changeOnboarding, changeWelcomeScreen, changeWidget } from '../manage.mjs';
import { onboardingAfter } from '../reach.mjs';
import { welcomeGet } from '../reads.mjs';
import { group } from './declare.mjs';
import { DONE, channel, flag, id, list, obj, one, opt, orNull, partly, role, said, server } from './shapes.mjs';

const emoji = opt(orNull(obj({ id: opt(orNull(id('서버 이모지 번호'))), name: opt(orNull(said(100, '이모지 글자나 이름'))), animated: opt(flag('움직이는지')) }, '이모지')));
const SCREEN = {
  on: flag('켜져 있는지'), description: orNull(said(300, '서버 소개')),
  channels: list(obj({ channel, description: said(100, '채널 설명', { min: 1 }), emoji }), 5, '먼저 보일 채널. 전체를 대신한다'),
};
const ONBOARDING = {
  on: flag('켜져 있는지'), mode: one(['default', 'advanced'], '디스코드의 조건을 기본 채널로만 셀지, 질문까지 셀지'), defaultChannels: list(channel, 500, '모두에게 처음부터 보일 채널', { unique: true }),
  questions: list(obj({
    id: opt(id('있던 질문의 번호. 새것이면 뺀다')), title: said(100, '질문', { min: 1 }), type: one(['multiple_choice', 'dropdown'], '모양'), single: flag('하나만 고르는지'), required: flag('꼭 답해야 하는지'), first: flag('들어올 때 묻는지'),
    answers: list(obj({ id: opt(id('있던 답의 번호. 새것이면 뺀다')), title: said(50, '답', { min: 1 }), description: opt(orNull(said(100, '설명'))), channels: list(channel, 500, '고르면 보일 채널', { unique: true }), roles: list(role, 250, '고르면 받을 역할', { unique: true }), emoji }), 50, '답', { min: 1 }),
  }), 50, '질문. 전체를 대신한다'),
};
const WIDGET = { on: flag('켜져 있는지'), channel: orNull({ ...channel, about: '초대가 가리킬 채널' }) };

// ── in Discord's words ──
const picture = (e) => ({ emoji_id: e?.id ?? null, emoji_name: e?.name ?? null });
const screenOf = (s) => ({ enabled: s.on, description: s.description, welcome_channels: s.channels?.map((c) => ({ channel_id: c.channel, description: c.description, ...picture(c.emoji) })) });
const onboardingOf = (o) => ({
  enabled: o.on, mode: o.mode && ['default', 'advanced'].indexOf(o.mode), default_channel_ids: o.defaultChannels,
  prompts: o.questions?.map((q) => ({
    id: q.id, type: ['multiple_choice', 'dropdown'].indexOf(q.type), title: q.title, single_select: q.single, required: q.required, in_onboarding: q.first,
    options: q.answers.map((a) => ({ id: a.id, title: a.title, description: a.description, channel_ids: a.channels, role_ids: a.roles, ...picture(a.emoji), emoji_animated: a.emoji?.animated ?? false })),
  })),
});
/** Discord's own answer; `changeOnboarding` says no to it in its words. */
async function notACommunity(hands) {
  await changeOnboarding(hands, {});
  throw refusal('E_NOT_CONNECTED', { message: '이 서버의 온보딩이 지금 어떤지 확인하지 못해서 하지 않았습니다. 아무것도 바뀌지 않았습니다.', next: '잠시 뒤에 다시 하세요.', details: { why: 'discord_unknown' } });
}
/** Up to three requests: all are looked at before the first is sent, and when one fails it is said which were done. */
const change = doing(async (p, handed, { running }) => {
  const parts = [['환영 화면', p.screen, (h) => changeWelcomeScreen(h, screenOf(p.screen))], ['온보딩', p.onboarding, (h) => changeOnboarding(h, onboardingOf(p.onboarding))], ['위젯', p.widget, (h) => changeWidget(h, { enabled: p.widget.on, channel_id: p.widget.channel })]];
  const asked = parts.filter(([, sent]) => sent && Object.values(sent).some((v) => v !== undefined));
  if (!asked.length) throw refusal('E_BAD_PARAMS', { details: { problems: [{ path: '(전체)', message: 'screen, onboarding, widget 가운데 바꿀 것을 하나는 적어야 합니다.' }] } });
  const hands = await handsFor(p, handed), steps = [];
  if (p.onboarding) {
    // Switched on again, it hands out what was saved: all of that has to be his to give, and the bot's.
    const now = await nowFor('welcome.set', p, handed), acts = now.onboarding?.on ? now.onboarding.questions.flatMap((q) => q.answers.flatMap((a) => a.roles)) : [];
    if (now.onboarding) { await hands.may.bot('MANAGE_ROLES'); await hands.may.handsOut({ roleIds: onboardingAfter(p.onboarding, now.onboarding).gives }, { roleIds: acts }); const comes = allThatComes(comesByAnswer(p, now)); if (comes.length) await hands.may.brings(comes); }
    // Of a server that is no community here and is one for Discord, nobody knows what is saved in it.
    else await notACommunity(hands);
    if (running) await mustBeJudged('welcome.set', p, handed, now, onboardingAfter(p.onboarding, now.onboarding).handsOut);
  }
  for (const [name, , look] of asked) steps.push([name, await look(hands)]);
  return async () => {
    const done = [];
    for (const [name, go] of steps) {
      try { await go(); } catch (e) {
        if (!done.length) throw e;
        const why = during(e, handed, !!e?.isRateLimit); // "not now, nothing has changed" is true of the first step only
        throw refusal(why.code, { message: `${done.join(', ')}은 바꿨고, ${name}에서 멈췄습니다. ${why.message}`, next: why.next, details: { ...why.details, done, stopped: name } });
      }
      done.push(name);
    }
  };
});

export default group('welcome', '환영', [
  {
    name: 'welcome.get', about: '환영 화면·온보딩·위젯 보기', kind: 'read', alone: true, params: { server }, web: ['GET /api/guilds/:guildId/welcome-screen', 'GET /api/guilds/:guildId/onboarding', 'GET /api/guilds/:guildId/widget'], run: welcomeGet,
    gives: { screen: orNull(obj(SCREEN, '환영 화면. 커뮤니티 서버가 아니거나 만든 적이 없으면 null')), onboarding: orNull(obj(ONBOARDING, '온보딩. 커뮤니티 서버가 아니면 null')), widget: obj(WIDGET, '위젯') },
  },
  {
    name: 'welcome.set', about: '환영 화면·온보딩·위젯 바꾸기', example: { screen: { on: true, description: '어서 오세요' } }, kind: 'write', riskyWhen: 'onboardingHandsOut', alone: true, web: ['PATCH /api/guilds/:guildId/welcome-screen', 'PUT /api/guilds/:guildId/onboarding', 'PATCH /api/guilds/:guildId/widget'],
    params: { server, screen: opt(obj(partly(SCREEN), '환영 화면. 적은 것만 바뀐다')), onboarding: opt(obj(partly(ONBOARDING), '온보딩. 적은 것만 바뀐다')), widget: opt(obj(partly(WIDGET), '위젯. 적은 것만 바뀐다')) },
    gives: DONE, ...change,
  },
]);
