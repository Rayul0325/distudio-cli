/**
 * The vault of this computer for secrets: the keychain of a Mac, the Credential Manager of Windows. A secret goes in and
 * comes out over the standard input and output of a program of the system, so it stands in no argument and no file.
 * What the vault does not do: any program that this person runs can ask the same way.
 */
import { MISSING, ask, helperOf } from './helper.mjs';
import { SAY } from './say.mjs';

/** Neither may hold what ends a word or a line for the program it is given to. */
const NAME = /^[\w.:/#[\]-]{1,300}$/, SECRET = /^[\w.-]{1,500}$/;

const MAC = '/usr/bin/security', SERVICE = 'distudio', NOT_THERE = 44;
function keychain(env) {
  const shut = () => SAY.vaultShut('맥의 키체인이'), go = (args, input) => ask(MAC, args, { input, env: { HOME: env.HOME ?? '', PATH: '/usr/bin:/bin' } });
  const get = async (name) => { const { code, out } = await go(['find-generic-password', '-s', SERVICE, '-a', name, '-w']); if (code === NOT_THERE) return null; if (code !== 0) throw shut(); return out.replace(/\n$/, ''); };
  return {
    kind: 'keychain', get,
    // With -i it reads its commands from standard input. It does not say whether one of them failed, so that is looked at.
    async put(name, secret) { await go(['-i'], `add-generic-password -U -s ${SERVICE} -a "${name}" -w "${secret}"\n`); if (await get(name) !== secret) throw shut(); },
    async drop(name) { const { code } = await go(['delete-generic-password', '-s', SERVICE, '-a', name]); if (code !== 0 && code !== NOT_THERE) throw shut(); return code === 0; },
  };
}

function credentialManager(env) {
  const helper = helperOf(env);
  const go = async (act, name, input) => { const got = await helper([act, `${SERVICE}:${name}`], input); if (got.code !== 0 && got.code !== MISSING) throw SAY.vaultShut('윈도우의 자격 증명 관리자가'); return got; };
  return {
    kind: 'credential-manager',
    async get(name) { const { code, out } = await go('get', name); return code === MISSING ? null : out; },
    async put(name, secret) { const { code } = await go('put', name, secret); if (code !== 0) throw SAY.noVault(); },
    async drop(name) { return (await go('drop', name)).code === 0; },
  };
}

/** @param {{ env: Record<string, string | undefined>, platform?: NodeJS.Platform, folder?: any }} from @returns {null | { kind: string, get: (name: string) => Promise<string | null>, put: (name: string, secret: string) => Promise<void>, drop: (name: string) => Promise<boolean> }}  `drop` says whether it was there */
export function vaultOf({ env, platform = process.platform }) {
  const it = platform === 'darwin' ? keychain(env) : platform === 'win32' ? credentialManager(env) : null;
  if (!it) return null;
  const named = (name) => { if (!NAME.test(name)) throw new TypeError('no name for the vault'); };
  return {
    kind: it.kind,
    get: async (name) => { named(name); return it.get(name); }, drop: async (name) => { named(name); return it.drop(name); },
    put: async (name, secret) => { named(name); if (!SECRET.test(secret)) throw new TypeError('no secret for the vault'); return it.put(name, secret); },
  };
}
