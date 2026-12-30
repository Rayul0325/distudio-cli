/**
 * One server in the hands of one's own bot, for the acts of core/manage.mjs (`Hands` in core/ports.d.ts). Nobody is signed
 * in, so only the bot is asked whether it may; what cannot be found out is a no.
 */
import { randomBytes } from 'node:crypto';
import { SAY } from '../../core/access.mjs';
import { sureOf } from '../../core/acting.mjs';
import { ARCHIVE_LOG, ARCHIVE_NAME, ARCHIVE_NOTE } from '../../core/archive-name.mjs';
import { archiveCategory } from '../../core/archive-memory.mjs';
import { isId } from '../../core/discord-values.mjs';
import { No } from '../../core/manage.mjs';
import { botCannot } from '../../core/manage-words.mjs';
import { newlyHanded } from '../../core/own-ids.mjs';
import { quoted } from '../../core/quote.mjs';
import { REFUSALS, allHeld, idsToCheck, keyOf, mayDo, refuseMember } from '../../core/refusals.mjs';
import { holds, refuseRole } from '../../core/standing.mjs';
import { Said } from './discord.mjs';
import { fetchFile } from './file.mjs';
import { isHidden, rolesOf, saidIn, standingIn } from './raw.mjs';

const MOST_REASON = 512, NOBODY = { parse: [] };
/** Words in a message, as Discord's components have them. */
const text = (content) => ({ type: 10, content });
/** What stands in Discord's record: what was done, by what, and only then why. @param {string} what @param {string | undefined} client @param {string} [why] */
export function recordOf(what, client, why) {
  const ours = `${what}. 이 봇을 가진 사람의 컴퓨터에서 distudio 프로그램으로${client ? `(${quoted(client, 40)})` : ''}`, marked = '. AI가 적은 까닭: ';
  return `${ours}${why ? marked + quoted(why, MOST_REASON - ours.length - marked.length - 5) : ''}`.slice(0, MOST_REASON);
}

/** A question of the onboarding that Discord has not numbered yet needs a number all the same. */
let step = 0;
const newId = () => (((BigInt(Date.now()) - 1_420_070_400_000n) << 22n) | BigInt((step += 1) & 0xfff)).toString();

/** Fields and one file, as a form. @param {{ fields: Record<string, string>, file: { body: Buffer, filename: string, contentType: string } }} form */
export function formOf({ fields, file }) {
  const mark = `distudio-${randomBytes(18).toString('hex')}`, plain = (s) => String(s).replace(/[\r\n"\\]/g, '_'), head = (more) => `--${mark}\r\nContent-Disposition: form-data; ${more}\r\n`;
  const parts = Object.entries(fields).map(([k, v]) => Buffer.from(`${head(`name="${plain(k)}"`)}\r\n${v}\r\n`));
  return { type: `multipart/form-data; boundary=${mark}`, bytes: Buffer.concat([...parts, Buffer.from(`${head(`name="file"; filename="${plain(file.filename)}"`)}Content-Type: ${plain(file.contentType)}\r\n\r\n`), Buffer.from(file.body), Buffer.from(`\r\n--${mark}--\r\n`)]) };
}

/**
 * @param {{ view: ReturnType<typeof import('./view.mjs').viewOf>, ask: (call: import('./discord.mjs').Call) => Promise<any>, server: string, bot: string, reason: string, now: () => number, keepArchive: (kept: { category: string, log: string | null }) => Promise<void>, archive: import('./raw.mjs').Archive, file?: typeof fetchFile }} from
 * @returns {Promise<import('../../core/ports.d.ts').Hands>}
 */
export async function handsOf({ view, ask, server, bot, reason, now, archive, keepArchive, file = fetchFile }) {
  const raw = await view.raw(server); if (!raw) throw SAY.discordAway();
  const here = new Map(raw.channels.filter((c) => !isHidden(c)).map((c) => [c.id, c]));
  /** As it is by now: somebody may have changed it since. */
  const standing = async () => { const [guild, me] = await Promise.all([view.guild(server), view.member(server, bot)]); if (!guild || !me) throw SAY.discordAway(); return { guild, is: standingIn(guild, me, now()) }; };
  async function roleOf(id) {
    const { guild, is } = await standing(), role = rolesOf(guild.roles).find((r) => r.id === id); if (!role) throw new No(404, { error: REFUSALS.roleGone[1], code: REFUSALS.roleGone[0] });
    // Discord lets a bot give a role that can do more than the bot itself; only its place counts.
    const no = keyOf('roles', refuseRole(is, { id: role.id, position: role.position, managed: role.managed })); if (no) throw botCannot(no);
  }
  /** @type {import('../../core/ports.d.ts').Hands['may']} */
  const may = {
    async member(act, id, { roleId, silencing } = {}) {
      const { guild, is } = await standing(), found = await view.member(server, id), target = found && standingIn(guild, found, now()), no = isId(id) ? refuseMember(act, is, target) : { status: 404, key: 'targetGone' };
      if (no) { if (no.status === 403) throw botCannot(no.key); throw new No(no.status, { error: REFUSALS[no.key][1], code: REFUSALS[no.key][0] }); }
      if (roleId !== undefined) await roleOf(roleId);
      if (silencing && target && holds(target, 'ADMINISTRATOR')) throw botCannot('administrator');
    },
    async within(ids, already = async () => []) {
      const asked = idsToCheck(ids); if (!asked.length) return;
      const { guild } = await standing(), has = { channels: async (id) => here.has(id), roles: async (id) => guild.roles.some((r) => r.id === id), members: async (id) => !!(await view.member(server, id)) }, missing = [];
      for (const [kind, id] of asked) if (!(await has[kind](id))) missing.push(id);
      if (missing.length && !allHeld(missing, await already())) throw new No(400, { error: REFUSALS.notHere[1], code: REFUSALS.notHere[0] });
    },
    async permission(permission, { channel = null, inPlace, own } = {}) {
      const { is } = await standing(); if (mayDo(is, permission, { rows: channel ? saidIn(channel) : null, everyone: server, inPlace })) return;
      if (own && holds(is, own.permission)) try { if ((await own.maker()) === bot) return; } catch (e) { if (e instanceof Said && e.status === 404) return; throw e; } // nothing there to protect; Discord's own answer follows
      throw botCannot(permission);
    },
    async handsOut(config, before) { const { give, take } = newlyHanded(config, before); for (const id of [...give, ...take]) await roleOf(id); },
    bot: (permission) => may.permission(permission),
  };
  const send = async ({ form, reason: _, ...call }) => { try { return await ask({ ...call, reason, ...(form && { form: formOf(form) }) }); } finally { view.changed(server); } };
  return {
    server, may, now, newId, file, forget: () => view.changed(server), channel: (id) => here.get(id) ?? null,
    ask: async (call) => (call.method === 'GET' ? ask({ method: 'GET', path: call.path }) : send(call)),
    /** As server-utils/shared/archive-setup.mjs makes it: the category that only administrators see, and in it the channel for what was changed. */
    async archive() {
      const { guild } = await standing(), channels = await view.channels(server), bosses = guild.roles.filter((r) => (BigInt(r.permissions) & 8n) === 8n);
      let category = archiveCategory(archive.category, channels);
      const made = async (body) => sureOf(await send({ method: 'POST', path: `/guilds/${server}/channels`, body })).id;
      category ??= await made({ name: ARCHIVE_NAME, type: 4, position: Math.max(0, ...channels.filter((c) => c.type === 4).map((c) => c.position || 0)) + 101, permission_overwrites: [{ id: server, type: 0, deny: '1049600' }, ...bosses.map((r) => ({ id: r.id, type: 0, allow: '1024' }))] });
      let log = channels.find((c) => c.parent_id === category && c.name === ARCHIVE_LOG)?.id ?? null;
      await keepArchive({ category, log });
      if (!log) {
        log = await made({ name: ARCHIVE_LOG, type: 0, parent_id: category, topic: 'DIStudio 시스템 로그 채널 - 삭제 금지', permission_overwrites: [{ id: server, type: 0, deny: '3072' }, { id: bot, type: 1, allow: '3072' }, ...bosses.map((r) => ({ id: r.id, type: 0, allow: '1024', deny: '2048' }))] });
        await keepArchive({ category, log });
        const note = sureOf(await send({ method: 'POST', path: `/channels/${log}/messages`, body: { flags: 1 << 15, components: [{ type: 17, accent_color: 0xfaa81a, components: [text(`# ${ARCHIVE_NOTE.title}`), text(ARCHIVE_NOTE.about), { type: 14, spacing: 1 }, text(ARCHIVE_NOTE.deleted)] }], allowed_mentions: NOBODY } }));
        await send({ method: 'PUT', path: `/channels/${log}/messages/pins/${note.id}` });
      }
      return category;
    },
  };
}
