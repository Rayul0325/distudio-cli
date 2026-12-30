import { group, shut } from './declare.mjs';

export default group('log', '기록', [
  shut('log.list', '서버 기록과 감사 기록 보기', ['GET /api/guilds/:guildId/server-logs', 'GET /api/guilds/:guildId/audit-logs']),
]);
