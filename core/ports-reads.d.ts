// What the features that only read ask for (`handed.ports.reads`, core/reads.mjs and core/reads-kept.mjs).
import type { DiscordAnswer } from './ports.d.ts';
import type { Listed } from './member-list.mjs';

type Maybe<T> = T | Promise<T>;

/** A member of whom only what the list shows is known. `roles` without @everyone, the highest first; `joined`: milliseconds. */
export type Person = Listed & { avatar: string | null; bot: boolean; roles: string[]; joined: number | null };
export interface ServerFacts { name: string; icon: string | null; description: string | null; ownerId: string; members: number | null; boostLevel: number; boosts: number; features: string[] }
/** A row that remembers a channel of the archive, with the names of the table. */
export interface ArchivedRow { original_name?: string | null; original_parent_id?: string | null; archived_at?: string | null }

/**
 * With a bot of one's own only the first part is there. Whatever Discord gave no answer to is an error here, never an
 * empty list; what is not there is null.
 */
export interface Reads {
  /** Milliseconds since 1970. */
  now(): number;
  /** One question to Discord, at an address of core/discord-says.mjs. A no of Discord is an answer (`ok` false); no answer at all is an error. */
  ask(path: string): Promise<DiscordAnswer>;
  /** The number of the bot's application, for the address that invites it. */
  clientId(): Maybe<string>;
  /** null: the bot is not in it. */
  server(guildId: string): Maybe<ServerFacts | null>;
  /** All members but bots; null when not all of them are known. */
  members(guildId: string): Maybe<Person[] | null>;
  /** What is written down of the archive: its category, the channel for the record of changes, and its channels by id. */
  archive(guildId: string): Maybe<{ category?: string; log?: string | null; rows: Record<string, ArchivedRow> }>;

  // ── what DIStudio keeps. In the shape the addresses of the web answer with, from the same functions (server-utils/shared) ──
  /** Which of these servers stand in the public list. */
  inHub?(guildIds: string[]): Maybe<string[]>;
  /** What was counted of members, of all or of `ids`: gives the numbers for one id. */
  numbers?(guildId: string, ids?: string[]): Maybe<(userId: string) => { messages: number; voiceMinutes: number; level: number; xp: number; coins: number; dailyStreak: number }>;
  bots?(guildId: string): Maybe<{ configs: any[]; shop: any[]; commands: any[]; youtube: any[] }>;
  stats?: Record<'activity' | 'economy' | 'levels' | 'rankings' | 'presence' | 'presence_history' | 'realtime' | 'channels' | 'hours' | 'roles' | 'channel', (guildId: string, asked: any) => Maybe<any>>;
  /** `by`: who reads, so that a view is counted once for each person. */
  templates?: { find(asked: any): Maybe<any[]>; get(id: string, by: string): Maybe<any | null> };
  /** `one`: null when it is not public, or not there. */
  hub?: { find(asked: any): Maybe<any[]>; one(guildId: string): Maybe<any | null> };
  /** `one`: null also when this person may not see it. */
  market?: { find(asked: any): Maybe<{ total: number; products: any[] }>; one(id: string, by: string, language?: string): Maybe<{ product: any; reviews: any[] } | null> };
  posts?: { find(asked: any): Maybe<any[]>; one(id: string, by: string): Maybe<{ post: any; comments: any[] } | null> };
}
