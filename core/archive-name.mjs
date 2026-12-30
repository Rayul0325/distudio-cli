/**
 * The category in which removed channels are kept, as it is called in Discord. The first name said "cannot be recovered
 * when deleted", which is not so: Discord leaves the channels standing outside it. Servers that have it under that name
 * keep it; both are known everywhere.
 */
export const ARCHIVE_NAME = '🧰 DIStudio 보관함'; // i18n-data: real Discord category name, written and found by the server
const FIRST = '🧰 DIStudio 관리 영역'; // i18n-data: how the first name began
export const isArchiveName = (name) => name === ARCHIVE_NAME || String(name ?? '').startsWith(FIRST);
/** The channel in it where changes are written down. */
export const ARCHIVE_LOG = 'distudio-log';
/** Pinned once in distudio-log when the keeping place is made. The same facts as the window that makes it (editor:mgmt). */
export const ARCHIVE_NOTE = {
  title: 'DIStudio 보관함', // i18n-data: written into Discord
  about: '편집기에서 지운 채널을 바로 없애지 않고 이 카테고리에 보관합니다. 메시지까지 그대로 남고, DIStudio 편집기에서 언제든 되돌려 놓을 수 있습니다.', // i18n-data: written into Discord
  deleted: '**이 카테고리를 지우면** 보관한 채널은 카테고리 밖에 비공개로 남습니다.\n**보관한 채널을 디스코드에서 직접 지우면** 메시지까지 사라지고 되돌릴 수 없습니다.\n이 채널에는 변경 기록을 적습니다.', // i18n-data: written into Discord
};
