/**
 * Which site this program is connected to, and with which key. The key is in the vault, under the address it was made
 * for, so another address never gets it; what is kept in the work folder is only the address. For a computer without a
 * vault the key comes in DISTUDIO_KEY. It is for distudio.xyz, or for the address that stands in the same breath:
 * dsk_…@https://address. DISTUDIO_SITE, which anybody can set for one call without knowing the key, sends it nowhere else.
 */
import { createHash, randomUUID } from 'node:crypto';
import { SITE, isKey, siteOf } from './remote.mjs';
import { SAY } from './say.mjs';

const FILE = 'settings.json';

/** @param {{ env: Record<string, string | undefined>, folder: any, vault: ReturnType<typeof import('./vault.mjs').vaultOf> }} from */
export function connectionOf({ env, folder, vault }) {
  /** Another work folder is another connection. */
  const nameOf = (site) => (folder.usual ? site : `${site}#${createHash('sha256').update(folder.root).digest('hex').slice(0, 16)}`);
  const askedSite = () => { if (!env.DISTUDIO_SITE) return null; const site = siteOf(env.DISTUDIO_SITE); if (!site) throw SAY.badSite(); return site; };
  /** What DISTUDIO_KEY holds. */
  const inEnvironment = () => {
    const [, key, named] = /^([^@]*)(?:@(.*))?$/s.exec(env.DISTUDIO_KEY ?? '') ?? [], site = named === undefined ? SITE : siteOf(named), asked = askedSite();
    if (!isKey(key) || !site) throw SAY.notAKey('환경 변수 DISTUDIO_KEY에 든 것이');
    if (asked && asked !== site) throw SAY.keyForAnother(site, asked);
    return { site, key };
  };
  let kept = null;

  /** @returns {Promise<{ site: string, by: string | null, made?: string }>}  where to, and what holds the key; without the key */
  async function where() {
    if (env.DISTUDIO_KEY) return { site: inEnvironment().site, by: 'environment' };
    const asked = askedSite();
    const { connection } = await folder.read(FILE) ?? {}, site = siteOf(connection?.site);
    return site && (!asked || asked === site) ? { site, by: String(connection.by), made: String(connection.made) } : { site: asked ?? SITE, by: null };
  }
  return {
    where,
    /** The site and its key. A program that runs long asks each time, so that `distudio disconnect` ends it there as well. */
    async open() {
      const { site, by, made } = await where();
      if (by === 'environment') return inEnvironment();
      if (!by) throw SAY.noKey();
      if (kept?.made !== made || kept.site !== site) {
        if (!vault) throw SAY.noVault();
        const key = await vault.get(nameOf(site));
        if (key === null) throw SAY.noKey();
        if (!isKey(key)) throw SAY.notAKey('보관함에 든 것이');
        kept = { site, made, key };
      }
      return { site, key: kept.key };
    },
    /** Puts the key into the vault, then writes down where it belongs. When that cannot be done the vault is as it was. */
    async connect(site, key) {
      if (!vault) throw SAY.noVault();
      const name = nameOf(site); let old = null, had, put = false;
      try {
        await folder.change(FILE, async (now) => {
          old = siteOf(now?.connection?.site); had = await vault.get(name); put = true;
          await vault.put(name, key);
          return { ...now, connection: { site, by: vault.kind, made: randomUUID() } };
        }, { patience: 20_000 });
      } catch (error) {
        // Unless somebody else has put his there by now.
        if (put) try { if (await vault.get(name) === key) await (isKey(had) ? vault.put(name, had) : vault.drop(name)); } catch { throw SAY.keyStays(); }
        throw error;
      }
      if (old && old !== site) await vault.drop(nameOf(old));
      return { site, by: vault.kind };
    },
    /**
     * Also a key that nothing speaks of any more goes, when it stands under the address that is asked for or the usual one:
     * the file that named it may be damaged or gone. @returns {Promise<boolean>}  was there anything?
     */
    async disconnect() {
      const others = new Set([askedSite() ?? SITE, SITE]); let gone = false, unread = null;
      const drop = async (site) => { others.delete(site); if (vault && await vault.drop(nameOf(site))) gone = true; };
      kept = null;
      try {
        if (await folder.read(FILE)) await folder.change(FILE, async (now) => {
          const site = siteOf(now?.connection?.site);
          if (!site) return undefined;
          await drop(site); gone = true; // first: a key that nobody knows of any more would stay for good
          const { connection: _, ...rest } = now;
          return rest;
        }, { patience: 20_000 });
      } catch (error) { if (!['damaged', 'newer', 'not_read'].includes(error?.details?.why)) throw error; unread = error; }
      for (const site of others) await drop(site);
      if (unread && !gone) throw unread;
      return gone;
    },
  };
}
