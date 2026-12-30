/** What `distudio help` says, made from the declarations. */
import { GROUPS } from '../core/features/index.mjs';
import { commandLine, exampleOf, plain } from '../core/features/examples.mjs';
import { kindSays } from '../core/features/tools.mjs';
import { ERRORS } from '../core/errors.mjs';
import { words } from '../core/values.mjs';
import { NOTICE } from './alone/say.mjs';

const groups = GROUPS.map((g) => ({ ...g, features: g.features.filter((f) => f.kind !== 'person') })).filter((g) => g.features.length);
const table = (rows) => { const wide = Math.max(...rows.map(([a]) => a.length)); return rows.map(([a, b]) => `  ${a.padEnd(wide)}  ${b}`); };
/** cmd of Windows obeys signs inside of quotes that are escaped for a program: there what needs quotes comes from a file. */
function example(f, windows) {
  const params = exampleOf(f.params);
  if (!windows || Object.values(params).every(plain)) return [`  ${commandLine(f, params)}`];
  return [`  ${commandLine(f, {})} --json:stdin < 값.json`, '  값.json에 적을 것 (UTF-8):', `  ${JSON.stringify(params)}`, '  PowerShell에서는 --json:file 값.json 으로 적습니다.'];
}
const need = (d) => (d.default !== undefined ? `빼면 ${JSON.stringify(d.default)}` : d.optional ? '빼도 됨' : '꼭');

/** Named values, and what is inside of them; what is deeper stands in the docs. */
function fields(of, before = '--', deep = 0) {
  return Object.entries(of).flatMap(([k, d]) => [`${'  '.repeat(deep + 1)}${before}${k}  (${need(d)}) ${[d.about, words(d)].filter(Boolean).join('. ')}`, ...inner(d, deep + 1)]);
}
function inner(d, deep) {
  if (deep > 3) return [];
  if (d.kind === 'object') return fields(d.fields, '', deep);
  if (d.kind === 'list' || d.kind === 'map') return inner(d.of, deep);
  if (d.kind === 'either') return Object.entries(d.of).flatMap(([word, f]) => [`${'  '.repeat(deep + 1)}${d.by}: ${word}`, ...fields(f, '', deep + 1)]);
  return [];
}

/** The same stands in the docs (scripts/core/docs.mjs). */
export const FOREIGN = [
  '남이 쓴 글(디스코드의 이름, 주제, 글)은 명령줄에 적지 마세요. 셸이 그 글을 명령으로 읽을 수 있고, 윈도우의 cmd에서는 따옴표로도 막지 못합니다.',
  '그런 글과, 프로그램이나 AI가 넣는 값은 --json:stdin(표준 입력), 로컬 API, MCP로 보냅니다.',
];
export const OWN = {
  connect: '사람이 연결 키를 넣는다. 이 컴퓨터의 암호 보관함에 들어간다. --site 주소, --stdin(다른 프로그램이 넣어 줄 때). --bot은 distudio.xyz 없이 쓸 내 봇의 토큰',
  allow: '내 봇으로 어느 서버에서 어디까지 할 수 있는지 사람이 정한다. --server 번호 --level off|read|draft|apply|risky. 꺼도 distudio.xyz로 넘어가지 않는다. 넘기려면 --server 번호 --site',
  disconnect: '이 컴퓨터에서 연결 키를 지운다. 키를 아주 없애는 일은 DIStudio에서 한다. --bot은 내 봇의 토큰과 켜 둔 서버', status: '어디에 연결되어 있고 어디까지 할 수 있는지', serve: '로컬 API를 연다', mcp: '표준 입출력으로 MCP를 한다', help: '이 글. help <묶음> <일>',
};
const usage = () => [
  'distudio <묶음> <일> --값 …    답은 표준 출력에 JSON으로, 오류는 표준 오류에 JSON으로 나옵니다.', '', '이 프로그램의 일', ...table(Object.entries(OWN)), '',
  '묶음', ...table(groups.map((g) => [g.name, `${g.title}: ${g.features.map((f) => f.name.slice(g.name.length + 1) + (f.kind === 'shut' ? '(닫힘)' : '')).join(', ')}`])), '',
  '값', '  글과 수는 그대로, 목록과 묶인 값은 JSON으로 적습니다.', '  --값:file 길 은 파일에서, --값:stdin 은 표준 입력에서 읽습니다. 그 밖에는 적은 글자를 그대로 보냅니다. 「--」로 시작하는 글은 --값=글 로 적습니다.', '  --json으로 여러 값을 한꺼번에, --approval로 서버 주인이 확인해 준 번호를 보냅니다.', ...FOREIGN.map((l) => `  ${l}`), '',
  '끝 번호', '  0 됨, 1 실패, 2 잘못 부름, 3 확인 필요, 4 연결 안 됨, 5 막힘', '',
  '내 봇으로 혼자 쓰기', '  distudio connect --bot 뒤에 서버마다 distudio allow로 켭니다. distudio.xyz가 없어도 설계, 적용, 되돌리기, 권한 설명, 멤버와 서버 관리가 됩니다.',
  '  위험한 일은 봇이 서버 주인에게 디스코드 메시지로 묻고, 주인이 ✅를 누른 뒤 같은 명령을 다시 실행해야 시작됩니다. 명령은 적용이 끝날 때까지 끝나지 않습니다.', `  ${NOTICE}`, '',
];
const ofGroup = (g) => [`${g.title} (${g.name})`, '', ...table(g.features.map((f) => [`distudio ${f.name.replace('.', ' ')}`, f.kind === 'shut' ? `${f.about} (AI에게 열지 않음)` : f.about])), '', `자세히: distudio help ${g.name} <일>`, ''];
const ofFeature = (f, windows) => {
  if (f.kind === 'shut') return [`${f.name.replace('.', ' ')}: ${f.about}.`, kindSays(f), ''];
  const params = Object.entries(f.params.fields);
  return [
    `${f.name.replace('.', ' ')}: ${f.about}.`, kindSays(f), '', ...(params.length ? ['받는 값', ...fields(f.params.fields)] : ['받는 값이 없습니다.']), '', '보기', ...example(f, windows), '',
    '오류', ...table(f.errors.map((c) => [c, `끝 번호 ${ERRORS[c].exit}. ${ERRORS[c].message}`])), '',
  ];
};

/** @param {string | undefined} group @param {string | undefined} act @param {boolean} windows @returns {string | null}  null: there is no such thing */
export function help(group, act, windows) {
  if (group === undefined || Object.hasOwn(OWN, group)) return usage().join('\n');
  const g = groups.find((x) => x.name === group), f = g && act !== undefined ? g.features.find((x) => x.name === `${group}.${act}`) : null;
  return !g || (act !== undefined && !f) ? null : (f ? ofFeature(f, windows) : ofGroup(g)).join('\n');
}
