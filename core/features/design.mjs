import { AROUND_STYLES, SEPARATOR_MAX, TREE_STYLES } from '../decoration.mjs';
import { applyActions, takeDesign, takeTemplate } from '../design-actions.mjs';
import { checkDesign, onServer, plainDesign, showDesign, viewDesign } from '../design-views.mjs';
import { diffDesign } from '../editor-model.mjs';
import { refusal } from '../errors.mjs';
import { marksIn, withHidden } from '../hide.mjs';
import { group } from './declare.mjs';
import {
  CHANNEL_SETTINGS, DESIGN, DONE, ROLE_SETTINGS, TYPES, aChannel, all, anyId, channelName, count, either, flag, freshId, id, int, link, list, obj, one, opt, orNull, own, overwrite, partly, permissions, roleId, roleName,
  said, server, some, text, thing, when, why,
} from './shapes.mjs';

const draft = own('초안 번호'), version = int(1, Number.MAX_SAFE_INTEGER, '내가 본 판 번호. 다르면 E_CONFLICT');
const maybeDraft = opt({ ...draft, about: '초안 번호. 빼면 지금 서버' });
const name = text(100, '초안 이름', { pattern: '\\S', like: '빈칸만은 아닌 100자까지의 글', example: '새 학기' });
const channels = list(anyId(), 500, '채널 번호들', { min: 1, unique: true });
const spot = { name: said(100, '이름'), type: aChannel.fields.type, parentId: orNull(anyId('들어 있는 카테고리')) };
const kept = { draft, version: { ...version, about: '새 판 번호. 다음에 고칠 때 보낸다' } };

/** One step inside a draft. They are done in this order, all or none; nothing of it reaches Discord before apply.run. */
export const ACTIONS = {
  'channel.add': {
    id: freshId('새 채널을 가리킬 이름. 같은 묶음의 다음 일에서 쓴다'), name: channelName, type: one(TYPES, '채널 종류', { default: 'text' }), parentId: opt(orNull(anyId('넣을 카테고리. 빼면 카테고리 밖'))),
    ...partly(CHANNEL_SETTINGS), permissionOverwrites: opt(list(overwrite, 1000, '카테고리의 권한에 더할 것. 빼면 카테고리와 같게')),
  },
  'channel.set': { channels, name: opt({ ...channelName, about: '새 이름. 채널이 하나일 때만' }), type: opt(one(['text', 'announcement'], '글 채널과 공지 채널은 서로 바꿀 수 있다')), ...partly(CHANNEL_SETTINGS) },
  'channel.move': { channels: { ...channels, about: '옮길 채널들, 또는 카테고리들. 서로의 차례는 그대로다' }, target: anyId('기준이 되는 채널이나 카테고리'), where: one(['before', 'after', 'inside'], '기준의 앞, 뒤, 안') },
  'channel.archive': { channels: { ...channels, about: '보관함으로 보낼 채널. 모두에게서 감추고, 있던 자리와 권한은 기억한다' } },
  'channel.restore': { channels: { ...channels, about: '보관함에서 있던 자리로 되돌릴 채널' } },
  'channel.delete': { channels: { ...channels, about: '진짜 지울 채널. 안의 글도 사라진다. 남기려면 channel.archive' } },
  'permission.set': {
    channels, who: roleId('역할이나 멤버의 번호. 모든 사람은 everyone'), type: one(['role', 'member'], '역할인지 멤버인지', { default: 'role' }),
    allow: permissions('켤 권한', { default: [] }), deny: permissions('끌 권한', { default: [] }), clear: permissions('정하지 않은 것으로 되돌릴 권한', { default: [] }),
  },
  'permission.remove': { channels, who: roleId('권한 줄을 뺄 역할이나 멤버') },
  'permission.private': { channels, on: flag('true면 모든 사람에게서 감춘다') },
  'permission.follow': { channels: { ...channels, about: '카테고리와 권한을 같게 할 채널' } },
  'role.add': { id: freshId('새 역할을 가리킬 이름. 같은 묶음의 다음 일에서 쓴다'), name: roleName, ...partly(ROLE_SETTINGS), permissions: permissions('켤 권한', { default: [] }), above: opt(roleId('이 역할 바로 위에. 빼면 맨 아래')) },
  'role.set': { role: roleId('역할 번호. 모든 사람은 everyone'), name: opt(roleName), ...partly(ROLE_SETTINGS), allow: permissions('켤 권한', { default: [] }), deny: permissions('끌 권한', { default: [] }) },
  'role.move': { role: roleId('옮길 역할'), target: roleId('기준이 되는 역할'), where: one(['above', 'below'], '기준의 위, 아래') },
  'role.delete': { roles: list(roleId(), 250, '지울 역할. 누가 가졌는지도 사라진다', { min: 1, unique: true }) },
  'look.around': { channels: { ...channels, about: '이름을 꾸밀 카테고리들' }, before: text(20, '이름 앞에 붙일 글', { min: 0, example: AROUND_STYLES[0].pre }), after: text(20, '이름 뒤에 붙일 글', { min: 0, example: AROUND_STYLES[0].suf }) },
  'look.tree': { channels: { ...channels, about: '안의 채널을 가지로 꾸밀 카테고리들' }, top: text(20, '카테고리의 첫 채널 앞', { example: TREE_STYLES[0].top }), middle: text(20, '가운데 채널 앞', { example: TREE_STYLES[0].mid }), bottom: text(20, '마지막 채널 앞', { example: TREE_STYLES[0].bot }) },
  'look.plain': { channels: { ...channels, about: '꾸민 것을 뗄 채널' } },
  'look.line': { symbol: text(10, '줄을 만들 글자', { example: '─' }), times: int(1, SEPARATOR_MAX, '되풀이할 수'), parentId: opt(orNull(anyId('넣을 카테고리'))) },
};

// ── what they share ──
const gone = () => refusal('E_NOT_FOUND', { message: '그런 초안이 없습니다.', next: 'design.list에서 번호를 확인하세요.' });
const another = (now) => refusal('E_CONFLICT', { message: `그 사이에 다른 곳에서 이 초안을 먼저 고쳤습니다. 지금 판은 ${now}입니다.`, next: 'design.open으로 지금 초안을 읽고 그 위에서 고치세요.', details: { version: now } });
const badValue = (path, message) => refusal('E_BAD_PARAMS', { details: { problems: [{ path, message }] } });
const time = (ms) => new Date(ms).toISOString();

export async function serverOf(handed, id, asked) {
  const server = await handed.ports.servers.read(id, asked);
  if (!server) throw refusal('E_NOT_CONNECTED', { message: '봇이 이 서버에 들어 있지 않습니다.', next: '봇이 서버에 들어 있는지 확인하세요.' });
  return server;
}
/** The draft with this number, when it is his and of this server. One of somebody else looks like one that never was. */
export async function draftOf(handed, { server, draft: id, version: seen }) {
  const it = await handed.ports.drafts.get(id, handed.who.userId);
  if (!it || it.guildId !== server) throw gone();
  if (seen !== undefined && it.version !== seen) throw another(it.version);
  return it;
}
/** The draft, or without one the server itself, on the server as it is now. */
async function shown(handed, params, asked) {
  const kept = params.draft === undefined ? null : await draftOf(handed, params), server = await serverOf(handed, params.server, asked);
  return { kept, server, ...(kept ? onServer(kept, server.design) : { design: server.design, moved: false }) };
}
const around = (server, handed) => ({ archive: server.archive, hidden: server.hidden, features: server.features, level: server.level, may: server.may, newId: handed.ports.newId });
const tooLarge = ({ of, size, most }) => refusal('E_LIMIT', { message: of === 'design' ? '이 설계는 디스코드가 허락하는 가장 큰 서버보다 커서 저장하지 않았습니다.' : '내 초안을 모두 합한 크기가 한도를 넘어서 저장하지 않았습니다.', next: of === 'design' ? '긴 주제나 채널마다의 권한을 줄이세요.' : '쓰지 않는 초안을 design.remove로 지운 뒤에 다시 하세요.', details: { why: 'too_large', size, most } });
/** Writes a changed draft; the server it was laid on is from now on what it is made from. @returns {Promise<number>} its new version */
async function write(handed, { draft: id, version: seen }, changed) {
  const saved = await handed.ports.drafts.save({ id, userId: handed.who.userId, version: seen, ...changed });
  if (saved.ok) return saved.version;
  throw saved.why === 'too_large' ? tooLarge(saved) : saved.why === 'other_version' ? another(saved.version) : gone();
}
const both = (design, server) => ({ design: plainDesign(design), server: plainDesign(server.design) });

async function edit(params, handed) {
  const { server, design, moved } = await shown(handed, params, { userId: handed.who.userId });
  const done = applyActions(design, params.actions, around(server, handed)), now = await write(handed, params, both(done.design, server));
  return { draft: params.draft, version: now, changes: diffDesign(server.design, done.design).count, made: done.made, notes: [...(moved ? ['그 사이에 서버가 바뀌어서, 초안을 지금 서버 위에 다시 놓고 고쳤습니다.'] : []), ...done.notes].map((n) => n.slice(0, 400)) };
}

async function template(params, handed) {
  const { server, design } = await shown(handed, params, { userId: handed.who.userId }), data = await handed.ports.templates.get(params.template);
  if (!data) throw refusal('E_NOT_FOUND', { message: '그런 템플릿이 없습니다.', next: 'template.search에서 번호를 확인하세요.' });
  const { design: next, wishes, ...counts } = takeTemplate(design, data, params.wishes, around(server, handed)), now = await write(handed, params, both(next, server));
  await handed.ports.templates.used(params.template, handed.who.userId);
  return {
    draft: params.draft, version: now, ...counts, more: wishes.length > 1000,
    wishes: wishes.slice(0, 1000).map((w) => ({ key: w.key, what: w.what, id: w.id, name: w.name, about: w.about, gains: w.gains, loses: w.loses, people: w.people })),
  };
}

async function save(params, handed) {
  const { server: guildId, draft: id, version: seen, name: called, design, deletes } = params, { userId } = handed.who, { drafts } = handed.ports;
  if (id !== undefined && seen === undefined) throw badValue('version', '있는 초안을 고칠 때는 내가 본 판 번호가 꼭 필요합니다.');
  if (id === undefined && seen !== undefined) throw badValue('version', '새 초안에는 판 번호를 적지 않습니다.');
  if (id !== undefined && called === undefined && !design) throw badValue('design', '바꿀 name이나 design을 적어야 합니다.');
  if (!design && deletes.length) throw badValue('deletes', 'design을 보낼 때만 적습니다.');
  const { kept, server, design: prior } = await shown(handed, params, { userId });
  // An address that was hidden from the AI comes back as our mark: there the draft keeps what it has.
  const whole = design && withHidden(design, prior), marks = whole ? marksIn(whole, 'design') : [];
  if (marks.length) throw refusal('E_BAD_PARAMS', { details: { problems: marks } });
  const taken = design ? takeDesign({ base: kept?.server ?? server.design, live: server.design, prior }, whole, deletes, around(server, handed), guildId) : { design: prior, archived: 0 };
  let now;
  if (kept) now = { id, version: await write(handed, params, { name: called?.trim(), ...(design && both(taken.design, server)) }) };
  else {
    now = await drafts.add({ userId, guildId, name: called?.trim() ?? '새 초안', ...both(taken.design, server) });
    if (now.why === 'too_large') throw tooLarge(now);
    if (!now.ok) throw refusal('E_LIMIT', { message: `초안은 한 사람이 ${now.most}개까지 둘 수 있습니다. 지금 ${now.count}개가 있습니다.`, next: '쓰지 않는 초안을 design.remove로 지운 뒤에 다시 하세요.', details: { count: now.count, most: now.most } });
  }
  const it = await drafts.get(now.id, userId);
  if (!it) throw gone();
  return { draft: now.id, version: now.version, archived: taken.archived, name: it.name, expiresAt: time(it.expiresAt) };
}

async function open(params, handed) {
  const { kept: it, server, design } = await shown(handed, params);
  return { draft: it.id, version: it.version, name: it.name, design: plainDesign(design), changes: diffDesign(server.design, design).count, url: handed.ports.draftUrl?.(it.guildId, it.id) ?? null, updatedAt: time(it.changedAt), expiresAt: time(it.expiresAt) };
}

async function view(params, handed) {
  const { design } = await shown(handed, params), strange = params.roles.find((id) => !design.roles.some((r) => r.id === id));
  if (strange) throw refusal('E_NOT_FOUND', { message: `설계에 없는 역할입니다: ${strange}`, next: 'design.show에서 역할 번호를 확인하세요.' });
  return viewDesign(design, params.roles);
}

export default group('design', '설계와 초안', [
  { name: 'design.read', about: '서버를 설계로 불러오기', kind: 'read', alone: true, params: { server }, gives: { ...DESIGN, archive: orNull(id('보관함 카테고리. 없으면 null')) }, web: ['GET /api/guilds/:id/details', 'GET /api/guilds/:guildId/roles'], run: async ({ server: id }, handed) => { const { design, archive } = await serverOf(handed, id); return { ...plainDesign(design), archive }; } },
  {
    name: 'design.show', about: '채널과 역할을 표로', kind: 'read', alone: true, params: { server, draft: maybeDraft }, errors: ['E_NOT_FOUND'], run: async (params, handed) => { const { design, server: now } = await shown(handed, params); return showDesign(design, now); },
    gives: {
      channels: all(obj({ id: anyId('채널 번호'), ...spot, open: flag('모든 사람에게 보이는지'), sees: list(roleId(), 251, '볼 수 있는 역할'), writes: list(roleId(), 251, '쓰거나 말할 수 있는 역할') }), 500, '위에서부터 차례대로'),
      roles: all(obj({ id: roleId('역할 번호'), name: said(100, '이름'), people: orNull(count('가진 사람 수. 서버 주인과 봇은 세지 않는다. 모르면 null')), risky: list(text(60), 60, '위험한 권한'), managed: flag('봇이나 연동이 관리하는지') }), 251, '높은 것부터'),
    },
  },
  {
    name: 'design.view', about: '고른 역할에게 보이는 모습', example: { roles: ['123456789012345678'] }, kind: 'read', alone: true, errors: ['E_NOT_FOUND'], run: view,
    params: { server, draft: maybeDraft, roles: list(roleId(), 250, '함께 가진 역할들. 비우면 역할이 없는 사람', { unique: true }) },
    gives: { channels: all(obj({ id: anyId('채널 번호'), ...spot, sees: flag('보이는지'), writes: flag('글을 쓸 수 있는지'), connects: opt(flag('음성에 들어갈 수 있는지')) }), 500, '위에서부터 차례대로') },
  },
  {
    name: 'design.check', about: '디스코드가 거절할 것 찾기', kind: 'read', alone: true, params: { server, draft }, errors: ['E_NOT_FOUND'], run: async (params, handed) => { const { design, server: now } = await shown(handed, params, { userId: handed.who.userId }); return checkDesign(design, now); },
    gives: { fine: flag('거절할 것이 없는지'), ...some('problems', obj({ ...thing, ...why }), 500, '거절할 것') },
  },
  {
    name: 'design.edit', about: '채널·역할·권한·꾸미기·보관을 초안에서 묶어 고치기', example: { draft: 'a1b2c3', version: 1, actions: [{ do: 'channel.add', id: 'new-rules', name: '규칙' }, { do: 'permission.set', channels: ['new-rules'], who: 'everyone', deny: ['SEND_MESSAGES'] }] }, kind: 'draft', alone: true, errors: ['E_NOT_FOUND', 'E_CONFLICT'], run: edit,
    params: { server, draft, version, actions: list(either('do', ACTIONS), 200, '차례대로 할 일. 하나라도 안 되면 아무것도 바뀌지 않는다', { min: 1 }) },
    gives: { ...kept, changes: count('지금 서버와 다른 것의 수'), made: all(obj({ id: anyId('번호'), what: one(['channel', 'role'], '무엇인지'), name: said(100, '이름') }), 1000, '새로 생긴 것'), notes: all(text(400), 201, '할 일마다 알아둘 것') },
    web: [
      'POST /api/guilds/:guildId/channels', 'PATCH /api/channels/:channelId', 'DELETE /api/channels/:channelId', 'POST /api/channels/:channelId/restore', 'PATCH /api/guilds/:guildId/channels/positions',
      'POST /api/guilds/:guildId/roles', 'PATCH /api/guilds/:guildId/roles/positions', 'PATCH /api/guilds/:guildId/roles/:roleId', 'DELETE /api/guilds/:guildId/roles/:roleId',
    ],
  },
  {
    name: 'design.template', about: '템플릿을 초안에 넣기', kind: 'draft', alone: false, errors: ['E_NOT_FOUND', 'E_CONFLICT'], web: ['POST /api/templates/:id/download'], run: template,
    params: { server, draft, version, template: own('템플릿 번호'), wishes: list(text(200), 1000, '이미 있는 것에도 하고 싶은 것. 먼저 비워서 부르면 답의 wishes에 무엇이 있는지 나온다', { unique: true, default: [] }) },
    gives: {
      ...kept, added: count('새로 넣은 것'), kept: count('이미 있어서 그대로 둔 것'), left: count('템플릿에 없지만 그대로 둔 것. 역할과 카테고리, 보관함이 없거나 가득 차서 못 옮긴 채널'), closed: count('모르는 역할 때문에 모두에게 닫은 채널'),
      ...some('wishes', obj({ key: text(200, 'params.wishes에 넣을 이름'), what: one(['role', 'channel'], '무엇인지'), id: roleId('번호'), name: said(100, '이름'), about: one(['permissions', 'look', 'settings'], '무엇이 다른지'), gains: list(text(60), 60, '생기는 권한'), loses: list(text(60), 60, '없어지는 권한'), people: orNull(count('가진 사람 수. 서버 주인과 봇은 세지 않는다. 모르면 null')) }), 1000, '템플릿이 다르게 하고 싶어 하지만 하지 않은 것'),
    },
  },
  {
    name: 'design.save', about: '내 초안 저장. 사람과 서버마다 따로', example: { name: '새 학기' }, kind: 'draft', alone: true, errors: ['E_NOT_FOUND', 'E_CONFLICT'], run: save,
    params: {
      server, draft: opt({ ...draft, about: '고칠 초안. 빼면 새 초안을 만든다' }), version: opt({ ...version, about: '내가 본 판 번호. draft를 줄 때 꼭 준다' }), name: opt(name),
      design: opt(obj(DESIGN, '설계 전체. 새 초안에서 빼면 지금 서버에서 시작한다. 빠진 채널은 보관함이 있으면 그리로 간다')), deletes: list(roleId(), 751, '설계에서 뺀 것 가운데 진짜 지울 채널과 역할. 적지 않으면 지우지 않는다', { unique: true, default: [] }),
    },
    gives: { ...kept, archived: count('설계에서 빠져서 보관함으로 보낸 채널'), name: said(100, '초안 이름'), expiresAt: when('더 고치지 않으면 지워지는 때') },
  },
  {
    name: 'design.open', about: '내 초안 열기', kind: 'draft', alone: true, params: { server, draft }, errors: ['E_NOT_FOUND'], run: open,
    gives: { ...kept, name: said(100, '초안 이름'), design: obj(DESIGN, '설계 전체'), changes: count('지금 서버와 다른 것의 수'), url: orNull(link('사람이 웹에서 여는 주소. 혼자 쓸 때는 null')), updatedAt: when('마지막으로 고친 때'), expiresAt: when('더 고치지 않으면 지워지는 때') },
  },
  {
    name: 'design.list', about: '내 초안 목록', kind: 'draft', alone: true, params: { server },
    run: async ({ server: id }, handed) => ({ drafts: (await handed.ports.drafts.list(handed.who.userId, id)).map((d) => ({ draft: d.id, version: d.version, name: d.name, updatedAt: time(d.changedAt), expiresAt: time(d.expiresAt) })), more: false }),
    gives: some('drafts', obj({ ...kept, name: said(100, '초안 이름'), updatedAt: when('마지막으로 고친 때'), expiresAt: when('더 고치지 않으면 지워지는 때') }), 100, '이 서버의 내 초안'),
  },
  {
    name: 'design.remove', about: '내 초안 지우기', kind: 'draft', alone: true, params: { server, draft }, gives: DONE, errors: ['E_NOT_FOUND'],
    run: async (params, handed) => { await draftOf(handed, params); if (!(await handed.ports.drafts.remove(params.draft, handed.who.userId))) throw gone(); return { done: true }; },
  },
]);
