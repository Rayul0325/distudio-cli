// What core never reaches for by itself. Whoever uses it hands these in, one by one, to the function that needs them:
// the web server, the browser, the command line, and a pretend Discord in memory (scripts/core).
// tests/core-boundary.test.mjs watches that nothing in here takes them from its surroundings.

import type { Risk } from './danger.mjs';
import type { Design } from './editor-model.d.mts';
import type { Standing } from './types.d.ts';
import type { Reads } from './ports-reads.d.ts';

/** Milliseconds since 1970. */
export type Clock = () => number;

/** An id for something that does not exist in Discord yet, like `c-…` or `role-…`. */
export type NewId = (kind: string) => string;

/** A sentence in the language of whoever reads it. */
export type Say = (key: string, values?: Record<string, unknown>) => string;

/** The language names are sorted in, like `ko`; undefined: the one of the machine. */
export type SortLocale = string | undefined;

/** One request to Discord. Core says which; it is sent, and waited for, outside. */
export interface DiscordCall { method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'; path: string; body?: unknown; reason?: string }
export interface DiscordAnswer { ok: boolean; status: number; body?: unknown; code?: number; message?: string }
export type AskDiscord = (call: DiscordCall) => Promise<DiscordAnswer>;

/** Where things are kept between two calls. */
export interface Store { get(key: string): unknown; put(key: string, value: unknown): void; remove(key: string): void }

/** Tells a person something, outside of the answer they are waiting for. */
export type Notify = (userId: string, text: string) => Promise<boolean>;

// ── what the features of core/features ask for while they run (`handed.ports`) ──

/** A server as it is now, in the words of the editor (readServer in core/design-views.mjs). */
export interface ServerNow {
  /** Everything the bot can see; channels it cannot see are in `hidden`. A role has `people`: how many hold it, null when that is not known. */
  design: Design;
  /** DIStudio's own category for removed channels. */
  archive: string | null;
  hidden: string[];
  /** Channels a community server must have: Discord deletes none of them. */
  needed: string[];
  /** How far it is boosted, 0 to 3. */
  level: number;
  /** Discord's names of what the server can. */
  features: string[];
  /** Who is there, by the roles they hold together, without bots and the owner (groupPeople in core/describe.mjs). */
  people: { known: boolean; groups: { roles: string[]; n: number }[] };
  /** What of the bot's settings hangs on the channels (core/bot-places.mjs); only with `may`. */
  bots?: import('./bot-places.mjs').Bots;
  /** Which roles a member has; null when that is not known, false when nobody has to be asked about him: the owner, or a bot. `named`: the same for those whom a row names, as plain data. */
  rolesOf?(member: string): string[] | null | false; named?: Record<string, string[] | null | false>;
  /** What the bot and the person may do; null when nobody was named. `me` null: the bot is his own, and he may what it may. */
  may: { bot: Standing; me: Standing | null; ownerId: string } | null;
}
/** A draft as it is kept. `server`: the design of the server it was made from. Times are milliseconds. */
export interface Draft { id: string; userId: string; guildId: string; name: string; design: Design; server: Design; version: number; createdAt: number; changedAt: number; expiresAt: number }
/**
 * A plan as it is kept (makePlan in core/plan.mjs). An apply sends `sends` and nothing else.
 *   sends    the order, as readOrder in core/apply-read.mjs takes it, with a `yes` to the risks that were told
 *   kept     what was said of it: `touches` what it reads and changes as it was, `risks`, `names` the id each new thing has in the draft and
 *            the one it is sent under, `counts`, `newPeople`, `final`
 *   sendsHash, touchesHash   SHA-256 of what is asked for (the same for the same request, whenever it is planned) and of `touches`
 */
export interface Plan {
  id: string; userId: string; connectionId: string; guildId: string; draftId: string | null; draftVersion: number | null;
  sends: Record<string, any>;
  kept: { touches: any; risks: Risk[]; names: Record<string, string>; counts: Record<'add' | 'change' | 'move' | 'archive' | 'delete' | 'skip', number>; newPeople: number | null; final: { what: string; id: string; name: string; code: string; why: string }[] };
  sendsHash: string; touchesHash: string; createdAt: number; expiresAt: number;
}
type Maybe<T> = T | Promise<T>;

/** What a yes of the owner can be about, one at a time (`reads` in core/confirm.mjs). Times as Discord gives them. */
export interface Things {
  /** The name Discord shows in the server. `timeoutUntil`: milliseconds. */
  member: { name: string; username: string; bot: boolean; owner: boolean; roles: string[]; timeoutUntil: number | null };
  ban: { username: string; reason: string | null };
  /** All of the server, by id. Channels the bot cannot see are not there. */
  roles: Record<string, { name: string; permissions: string[]; managed: boolean }>;
  channels: Record<string, { name: string; type: number; parent?: string | null }>;
  /** What the channels say about roles and members, by names; `unseen`: how many there are that the bot cannot see. */
  rows: { unseen: number; channels: Record<string, { name: string; type: number; rows: { id: string; allow: string[]; deny: string[] }[] }> };
  /** Without its secret address. */
  webhook: { name: string | null; channel: string; channelName: string | null };
  invite: { channel: string | null; channelName: string | null; by: string | null; maxUses: number; expiresAt: string | null };
  event: { name: string; description: string | null; startsAt: string; endsAt: string | null; status: number; channel: string | null; place: string | null };
  emoji: { name: string; animated: boolean };
  rule: { name: string; on: boolean; trigger: number; watches: unknown; actions: unknown; exemptRoles: string[]; exemptChannels: string[] };
  settings: Record<string, string | number | null>;
  onboarding: { on: boolean; mode: number | null; defaultChannels: string[]; questions: { id: string; title: string; answers: { id: string | null; title: string; roles: string[]; channels: string[] }[] }[] };
  /** What is saved of one feature of the bot, in all channels, with the lists that are kept beside it. */
  bots: { bots: { channel: string; on: boolean; settings: any; at?: string | null }[]; shop?: any[]; commands?: any[]; youtube?: any[]; /** The channels where a panel of it was put up. It goes on working when the feature is off. */ posted?: string[] };
  /** What people come to coins and levels by, and what coins buy (core/bot-effects.mjs). */
  played: import('./bot-effects.mjs').Money;
  /** What a backup file would bring about once it is filled in. */
  brings: Omit<ReturnType<typeof import('./bot-effects.mjs').broughtBy>, 'rows'> & import('./bot-places.mjs').Comes;
  /** All of the server, as far as the bot knows it now: the same as `servers.read` gives, without `may`. For what one feature makes and another pays for (core/bot-places.mjs). null: the bot of DIStudio does nothing here. */
  whole: Omit<ServerNow, 'may' | 'rolesOf'> | null;
  /** The roles that read every ticket. */
  staff: string[];
  /** A panel that surely stands in its channel, with what it was put up with. */
  panel: { settings: any };
  snapshots: { id: number; createdAt: string }[];
  hub: { public: boolean; description: string | null; category: string | null; tags: string | null };
  /** An apply, as undoing it would be now (undoShown in core/undo.mjs); null when it cannot be undone. */
  undo: { bound: string; startedAt: number; /** The name of whoever applied it. */ by: string | null; web: boolean; sends: Record<string, any>; design: Record<'channels' | 'roles', { id: string; name: string }[]>; risks: Risk[]; goes: ByKind; again: ByKind; used: ByKind; back: number; untouched: number; lost: { code: string; why: string }[] };
}
type ByKind = Record<'channels' | 'roles', string[]>;
/**
 * An apply as it is kept.
 *   before   { state, asked, names, draft }: what of the server before an undo can need (`needed` in core/apply-state.mjs), until the end what was asked for (askedBy in core/apply-journal.mjs), the id each new thing has
 *            in the draft and the one it was sent under, and the version of the draft. null: it could not be kept, or had to make room, so there is no undoing
 *   after    { journal, failed, draft, undo }: what was really written (core/apply-journal.mjs), what was not done, the new version of the draft, and how an undo stands
 *   result   small: { changed, done, failed, stage, total, finished }; `changed` is what counts for the hour, from the start on
 */
export interface ApplyRecord { id: string; guildId: string; userId: string | null; connectionId: string | null; via: string; planId: string | null; approvalId: string | null; status: 'running' | 'done' | 'partly' | 'failed' | 'undone' | 'undone_partly'; before: any; after: any; result: any; startedAt: number; endedAt: number | null; cutOffAt: number | null }
/** An apply or undo that waits or runs: `job` of core/apply.d.mts with its state. */
export interface ApplyJob { status: 'queued' | 'running' | 'completed' | 'failed'; phaseLabel: string; totalTasks: number; completedTasks: number; queuePosition: number; results: { success: any[]; errors: any[] }; channelIdMap: Record<string, string>; roleIdMap: Record<string, string> }
/** What the gate hands to a run. `use` is there when the owner's yes has to be used by the run itself. */
export interface Grant { ref: string; approval: string | null; settle(used: Record<string, number>): void; unused(): void; use?(start: any): Promise<{ ok: boolean; applyId?: string | null; why?: string }> }

/**
 * One server in the hands of whoever asks, for the acts of core/manage.mjs. With the plain addresses of Discord it can be
 * filled as well: `ask` sends, and `may` answers by core/refusals.mjs from what Discord says about the server.
 */
export interface Hands {
  server: string;
  /** Sends one request and gives what Discord answers. A refusal is an error with `response: { status, data }`; an error without it: nobody knows whether it was done. */
  ask(call: DiscordCall & { /** Sent as a form instead of a body. */ form?: { fields: Record<string, string>; file: { body: any; filename: string; contentType: string } } }): Promise<any>;
  /** May he do this? Each looks at the server as it is now, and throws `No` of core/manage.mjs when he may not or when it is not known. For an AI the bot is asked as well. */
  may: {
    /** Act on this member; with `roleId` also: touch this role, and with `giving` hand it to somebody. `silencing`: it is to take his voice, not to give it back. */
    member(act: import('./standing.mjs').Act, member: string, more?: { roleId?: string; giving?: boolean; silencing?: boolean }): Promise<void>;
    /** Are these of this server? `already`: the ids that stand there now, one that has gone since may stay. */
    within(ids: { channels?: any; roles?: any; members?: any }, already?: () => Promise<any>): Promise<void>;
    /** In the server, or in `channel`; with `inPlace` that other one will do in the channel; `own`: a lesser one for what he made himself. */
    permission(permission: string, at?: { channel?: any; inPlace?: string; own?: { permission: string; maker: () => Promise<string | undefined> } }): Promise<void>;
    /** May he give and take the roles that are handed out in `config` and were not in `before` (core/own-ids.mjs)? */
    handsOut(config: any, before: any): Promise<void>;
    /** Does the bot have this permission in the server? The web does not ask it: Discord does. */
    bot?(permission: string): Promise<void>;
  };
  /** A channel of this server as `may` takes it, or null. */
  channel(id: string): any;
  now: Clock;
  /** An id for a question of the onboarding that Discord has not numbered yet. */
  newId(): string;
  /** The file at an address that somebody gave; never from inside of a network. */
  file(url: string, how?: { timeout?: number; kind?: string; fallbackType?: string }): Promise<{ body: any; type: string }>;
  /** What was kept of this part of the server is old now. */
  forget(rest: string): void;
  /** Makes DIStudio's archive if there is none; gives the id of its category. */
  archive?(): Promise<string>;
}
/**
 * What only distudio.xyz keeps and does. Each looks whether it can be done, says no by throwing, and gives what does it.
 * `seen`: what was read when it was judged; when that is no longer so nothing is done (E_STALE).
 */
export interface Site {
  saveBot(server: string, by: { userId: string }, change: ReturnType<typeof import('./bot-change.mjs').changeOf>, seen: Things['bots']): Promise<() => any>;
  /** `easier`: the roles that people come to more easily by what counts then. */
  removeBot(server: string, by: { userId: string }, values: { channel: string; feature: string }, easier: import('./bot-places.mjs').Comes, seen: Things['bots']): Promise<() => any>;
  deployBot(server: string, by: { userId: string }, change: ReturnType<typeof import('./bot-change.mjs').changeOf>, seen: Things['bots']): Promise<() => Promise<{ messageId?: string; updated?: boolean; name?: string; saved: boolean }>>;
  /** Gives what the importer says (server-utils/export-import/importer.mjs). */
  restore(server: string, by: { userId: string }, values: { file: any; mode: string; dryRun: boolean; sections?: string[] }): Promise<() => any>;
  snapshot(server: string, by: { userId: string }): Promise<() => { id: string; createdAt: string }>;
  /** Gives the number of the template. */
  publish(server: string, by: { userId: string }, template: { title: string; description: string; category: string; tags: string[]; data: any }): Promise<() => string>;
  visibility(server: string, values: { public: boolean; description?: string; category?: string; tags?: string[] }): Promise<() => any>;
}

export interface Ports {
  /** The line of the changes of a server (server-utils/ai/turns.mjs). */
  turns?: { take(server: string): Promise<() => void>; changing(server: string): boolean; applying(server: string): boolean };
  servers: {
    /** null: the bot is not in this server. What could not be read is an error, never an empty server. */
    read(guildId: string, asked?: { userId?: string; /** Ask Discord for all members when not all are known. */ everybody?: boolean }): Maybe<ServerNow | null>;
    /** The roles that a feature of the bot or the onboarding gives to people without somebody deciding it each time; null when that is not known. */
    handedOut?(guildId: string): Maybe<string[] | null>;
  };
  /** What the features that only read ask for. */
  reads: Reads;
  /** One thing of a server as it is now, null when it is not there (or of another server). What could not be read is an error. */
  things?: { read<K extends keyof Things>(guildId: string, kind: K, id?: any, /** From Discord itself, not from what is remembered: for a member. */ asked?: boolean): Maybe<Things[K] | null> };
  /** The server for the person who asks. `reason`: why, in the words of the caller; it stands in the record of Discord behind ours. */
  hands?(server: string, by: { userId: string }, reason?: string): Promise<Hands>;
  /** Not there with a bot of one's own. */
  site?: Site;
  /** Each answers only for the drafts of this person. What cannot be done is an answer, not an error. */
  drafts: {
    get(id: string, userId: string): Maybe<Draft | null>;
    /** Newest first, without the designs. */
    list(userId: string, guildId: string): Maybe<Omit<Draft, 'design' | 'server' | 'userId'>[]>;
    add(draft: { userId: string; guildId: string; name: string; design: Design; server: Design }): Maybe<{ ok: true; id: string; version: number } | { ok: false; why: 'too_many'; count: number; most: number }>;
    /** Only while `version` is still the one that is kept, in one step with writing. What is not given stays. */
    save(draft: { id: string; userId: string; version: number; name?: string; design?: Design; server?: Design }): Maybe<{ ok: true; version: number } | { ok: false; why: 'not_there' } | { ok: false; why: 'other_version'; version: number }>;
    remove(id: string, userId: string): Maybe<boolean>;
  };
  /** Not there with a bot of one's own. */
  templates?: {
    /** What the template holds, as everybody may have it; null when there is none. */
    get(id: string): Maybe<unknown | null>;
    /** It has been put into a design; counted as the web counts it. */
    used(id: string, userId: string): Maybe<void>;
  };
  /** A plan ends after a while, unless a yes to it is still open. `get`: null when it ended, never was, or is of another connection. */
  plans: {
    add(plan: Omit<Plan, 'id' | 'createdAt' | 'expiresAt'>): Maybe<{ id: string; expiresAt: number }>;
    get(id: string, connectionId: string): Maybe<Plan | null>;
  };
  applies?: {
    /** How many channels and roles were changed through an AI within the last hour, by applying and by undoing; one that runs or was cut off counts with what it was going to change. null when that is not known. */
    changedLately(guildId: string): Maybe<number | null>;
    /** The apply this connection has started with this plan, also when the plan has ended since. */
    startedBy(guildId: string, planId: string, connectionId: string): Maybe<string | null>;
    /** With its states. One that was cut off is first closed by the server of now. */
    get(guildId: string, id: string): Maybe<ApplyRecord | null>;
    /** What runs or waits on this server, whoever has asked for it: its number, '' while it has none, null when nothing does. */
    busy(guildId: string): Maybe<string | null>;
    /** While it waits or runs. */
    job(id: string): ApplyJob | null;
    /** Newest first, without the states (`hasBefore` instead). `before`: only those that began before this one; null when that is none of this server. */
    list(guildId: string, asked: { limit: number; before?: string }): Maybe<{ records: any[]; more: boolean } | null>;
    /** The newest that can be undone. */
    newest(guildId: string): Maybe<string | null>;
    /** Has this very connection begun it within the last hour? */
    fresh(record: ApplyRecord, connectionId: string): boolean;
    /** The server as it is this moment, asked of Discord (stateOf in core/apply-state.mjs). */
    state(guildId: string): Maybe<any>;
    /** Is there a message, a thread, somebody, a setting of the bot, an invite or a webhook in these channels? Does a setting of the bot, the onboarding, the automod or an emoji speak of these roles? What is not known is a yes. */
    used(guildId: string, channels: string[], roles?: string[]): Maybe<Record<string, boolean>>;
    /**
     * Begins an apply (`plan`, `upTo`, `mayStart`) or an undo (`undo`, `work`, `bound`) and answers at once; E_BUSY while another one runs on this server. Nothing may wait between
     * the call and the start being written down: with a yes by `grant.use`, else after `mayStart` was told what the hour has seen, in the same transaction. `again`: the plan was
     * started before. It goes on by itself, and in the end calls `grant.settle` with what was really deleted, whatever happens. `still`: asked again when it had to wait its turn.
     */
    begin(work: { guildId: string; userId: string; connectionId?: string; via?: string; plan?: Plan; upTo?: number; mayStart?(changedLately: number | null): void; undo?: ApplyRecord; work?: any; bound?: string; grant: Grant; still(server: ServerNow): Maybe<Error | null> }): Promise<{ apply: string; status: 'queued' | 'running'; waiting: number } | { again: string }>;
  };
  /** An undo as it would be now, once for each call (`who` is the object a call is handed). */
  undoing?(guildId: string, id: string, who: { userId: string; connectionId: string }): ReturnType<typeof import('./features/apply.mjs').undoNow>;
  /** SHA-256 as 64 small letters. */
  fingerprint(text: string): Maybe<string>;
  /** Works out a long calculation where it holds up nobody (server-utils/shared/side.mjs); without it, it is done in place. */
  reckon?(name: 'makePlan' | 'undoWork', input: any, size: { channels: number; groups: number }): Promise<any>;
  /** Where a person opens a draft in the web; without it nowhere. */
  draftUrl?(guildId: string, id: string): string | null;
  newId?: NewId;
}
