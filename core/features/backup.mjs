import { doing } from '../acting.mjs';
import { group, shut } from './declare.mjs';
import { all, count, data, flag, list, map, obj, one, opt, own, server, text, when } from './shapes.mjs';

/** The parts of a backup file (server-utils/export-import/registry.mjs). */
export const SECTIONS = ['server_state', 'bot_configs', 'bot_deployments', 'management', 'custom_commands', 'youtube_notifications', 'levels', 'economy', 'attendance', 'analytics'];
const FILE = 10_000_000, sections = opt(list(one(SECTIONS), SECTIONS.length, '고를 부분. 빼면 모두', { min: 1, unique: true }));

/**
 * What the importer reports, in our words. Its own warnings are for a log. Nothing in it tells what is saved here: how many rows
 * of a merged file were there already, and whether a hidden place had a value, would answer guesses about what no AI may read.
 */
function restored({ dryRun, mode, sections: parts, notes = [], left = 0, off = 0, hiddenKept = 0, hiddenLeft = 0 }) {
  return {
    dryRun: !!dryRun,
    sections: Object.fromEntries(Object.entries(parts).map(([k, s]) => [k, { status: s.status, ...(s.recordCount !== undefined && { records: s.recordCount }), ...(s.fits !== undefined && { fits: s.fits }), ...(mode === 'replace' && s.inserted !== undefined && { inserted: s.inserted, skipped: s.skipped }) }])),
    notes: [
      hiddenKept + hiddenLeft > 0 && `파일에서 비밀값을 가려 둔 ${hiddenKept + hiddenLeft}곳은 ${dryRun ? '넣을 때 ' : ''}지금 저장된 값을 그대로 쓰고, 저장된 값이 없으면 뺍니다. 뺀 것은 필요하면 사람이 DIStudio에서 다시 적어야 합니다.`,
      notes.includes('edited') && '파일이 만들어진 뒤에 고쳐졌습니다.', left > 0 && `이 서버에 없는 채널의 것이거나 연결을 만든 사람이 줄 수 없는 역할을 파는 ${left}줄은 뺐습니다.`,
      off > 0 && `봇 기능 ${off}개는 이 서버에 없는 채널이나 역할, 또는 연결을 만든 사람이 줄 수 없는 역할이 들어 있어서 그 역할을 빼고 끈 채로 넣었습니다.`,
      !Object.keys(parts).length && '파일에 넣을 것이 없었습니다.',
    ].filter(Boolean),
  };
}

export default group('backup', '백업', [
  shut('backup.export', '백업 파일 만들기', ['GET /export/sections', 'GET /export', 'GET /snapshot/latest']),
  {
    name: 'backup.import', about: '백업으로 봇 설정·레벨·경제 자료를 갈아 끼우기', example: { file: { _meta: { version: 2 }, levels: [] }, mode: 'merge', dryRun: true }, kind: 'risky', alone: false, web: ['POST /import'],
    params: { server, file: data(FILE, '백업 파일의 내용'), sections, mode: one(['replace', 'merge'], 'replace 지금 것을 지우고 넣기, merge 지금 것에 더하기'), dryRun: flag('true면 무엇이 바뀌는지만 본다', { default: false }) },
    gives: {
      dryRun: flag('보기만 했는지'), sections: map(text(40), obj({ status: one(['preview', 'imported', 'empty', 'kept'], '어떻게 했는지'), records: opt(count('파일에 든 줄')), fits: opt(count('이 서버에 맞는 줄')), inserted: opt(count('넣은 줄. replace로 넣었을 때만')), skipped: opt(count('건너뛴 줄. replace로 넣었을 때만')) }), 20, '부분마다의 결과'),
      notes: all(text(400), 100, '알아둘 것'),
    },
    ...doing((p, { ports, who }) => ports.site.restore(p.server, who, p), restored),
  },
  {
    name: 'backup.snapshot', about: '지금 상태를 사본으로. 다섯 개가 넘으면 옛것이 지워진다', kind: 'risky', alone: false, web: ['POST /snapshot'],
    params: { server }, gives: { snapshot: own('사본 번호'), createdAt: when('만든 때') },
    ...doing((p, { ports, who }) => ports.site.snapshot(p.server, who), ({ id, createdAt }) => ({ snapshot: id, createdAt })),
  },
]);
