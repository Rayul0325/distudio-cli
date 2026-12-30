import type { countOrder } from './apply-risks.mjs';
import type { DiscordRow } from './describe.mjs';
import type { Standing } from './standing.mjs';

/** What is asked for, as core/apply-read.mjs has cleaned it. Without `was` in an item everything it says is wanted. */
export interface Order {
  channels: any[];
  roles: any[];
  /** The numbers of those roles whose permissions could not be read: they are left alone. */
  unread: number[];
  deleteChannelIds: string[];
  deleteRoleIds: string[];
  /** Only what is not so already is written. */
  skipUnchanged?: boolean;
  /** Only what is marked `moved` is put somewhere; the rest keeps the place it has now. */
  relative?: boolean;
  /** Every id the editor has seen in the server; something else in it means that it has to look again. */
  seen?: string[];
  /** A yes to deleting something and making it again under the same name. */
  remake?: boolean;
  /** The risks somebody said yes to, by their keys (core/danger.mjs). */
  yes?: string[];
}

/** A channel with the names discord.js has for its settings, and numbers for the kinds of them. */
export interface PictureChannel {
  id: string;
  name: string;
  type: number;
  parentId: string | null;
  /** Discord's number for its place: several can have the same, then the older one stands first. */
  rank: number;
  /** What it says about roles and members; the permissions as numbers in text. */
  rows: DiscordRow[];
  /** A thread is no channel of its own here. */
  thread: boolean;
  /** The bot cannot see it: there is only a stand-in for it. */
  hidden: boolean;
  topic?: string | null;
  nsfw?: boolean;
  bitrate?: number;
  userLimit?: number;
  rateLimitPerUser?: number;
  rtcRegion?: string | null;
  videoQualityMode?: number | null;
  defaultAutoArchiveDuration?: number | null;
  defaultThreadRateLimitPerUser?: number | null;
  defaultSortOrder?: number | null;
  defaultForumLayout?: number;
  defaultReactionEmoji?: { id: string | null; name: string | null } | null;
  availableTags?: { id: string; name: string; moderated: boolean; emoji: { id: string | null; name: string | null } | null }[];
}
export interface PictureRole {
  id: string;
  name: string;
  color: number;
  colors: { primaryColor: number; secondaryColor?: number | null; tertiaryColor?: number | null };
  hoist: boolean;
  mentionable: boolean;
  /** A number in text. */
  permissions: string;
  /** Counted from the bottom; `rawPosition` is Discord's own number, which has gaps and can be there twice. */
  position: number;
  rawPosition?: number;
  managed: boolean;
  tags?: any;
  unicodeEmoji?: string | null;
  iconUrl: string | null;
}
/** The server at one moment. Whoever hands it in may let every field be read only when it is asked for. */
export interface Picture {
  id: string;
  name: string;
  features: string[];
  channels: PictureChannel[];
  /** With @everyone, whose id is that of the server. */
  roles: PictureRole[];
  /** Whoever applies. */
  person: Standing & { roles: string[] };
  /** The place of the bot's highest role; null when the bot is not known. */
  botTop: number | null;
  /** Who is there, by the roles they hold together (groupPeople in core/describe.mjs). Asked for only at the beginning, as is `archive`. */
  people: { known: boolean; groups: { roles: string[]; n: number }[] };
  /** The category of the archive, and what is remembered of the channels in it (archivedWords in core/archive-memory.mjs). */
  archive: { categoryId: string | null; kept: { channelId: string; permissionOverwrites: any[] | null }[] };
}

/** The names are those of discord.js, and so are the options; permissions are numbers in text. */
export type Request =
  | { call: 'channels.create' | 'roles.create'; options: Record<string, any> }
  | { call: 'channel.edit' | 'role.edit'; id: string; options: Record<string, any> }
  | { call: 'channel.delete' | 'role.delete'; id: string; reason: string }
  | { call: 'channels.setPositions'; places: { channel: string; position?: number; parent?: string | null; lockPermissions?: false }[] }
  | { call: 'roles.setPositions'; places: { role: string; position: number }[] }
  /** An order of roles that says of this one that it stays where it is, with the number Discord gives it when the call is sent. */
  | { call: 'roles.renumber'; id: string }
  | { call: 'role.setPosition'; id: string; position: number; reason: string };

/** What Discord or the line to it said. `text`: what the error calls itself when it has no message; `stack` is only for the lines. */
export interface PlainError { message: string; code?: string | number; status?: number; httpStatus?: number; name?: string; text?: string; reasonCode?: string; rawError?: any; stack?: string }
/** `id` and `name` of what was made; `ids`: all that Discord has, when it was looked at; `counted`: what countOrder gave. */
export interface Answer { id?: string; name?: string; ids?: string[]; counted?: ReturnType<typeof countOrder>; error?: PlainError }

export type Do =
  | { ask: Request[] }
  | { wait: number; between?: true }
  | { look: 'channels' | 'roles' | 'members' }
  /** Only for a large server: the input of countOrder in core/apply-risks.mjs, and how large it is. */
  | { count: Parameters<typeof countOrder>[0]; size: { channels: number; groups: number } }
  | { keep: { remember: { channel: any; parent?: any } } | { forget: string } }
  | { end: { error?: string; code?: string } };

/** What has happened, as a call of core/apply-record.mjs: its name and what it is given. */
export type Note = [string, ...any[]];

export interface Progress {
  order: Omit<Order, 'seen' | 'remake' | 'yes'>;
  /** begin, counting (everybody is being asked for, or a large server is being counted), between (two tasks), task, end. */
  stage: 'begin' | 'counting' | 'between' | 'task' | 'end';
  /** Who applies, as he stood at the start. */
  atStart: Picture['person'] | null;
  /** The server as it was at the start: who stood where, and every id. */
  atFirst: { archiveId: string | null; places: Record<string, string[]>; ladder: string[]; channels: string[]; roles: string[] } | null;
  /** Has the server colours of more than one part? */
  enhanced: boolean;
  /** Channels whose permissions were counted as staying what they are, and why. */
  kept: Record<string, string>;
  /** `channel` and `role` are numbers in the lists of the order. */
  tasks: { type: string; channel?: number; role?: number; id?: string; name?: string; isCategory?: boolean; waited?: true }[];
  /** Which task it is at, and where inside of that; null before it has asked for anything. */
  index: number;
  at: any;
  /** How long it waits between two tasks, and how many went well since Discord last asked for patience. */
  pace: { delay: number; good: number };
  /** Channels left alone: they do not change their category by way of the order either. */
  left: string[];
  /** New ones, and those that have just come into another category: Discord gives them a place of its own choice there. */
  newcomers: string[];
  /** The category of whoever was moved by the order, which discord.js hears of later. */
  movedTo: Record<string, string | null>;
  /** Whom the order named. */
  reordered: { channel: string[]; role: string[] };
  troubles: { type: string; item: { id?: string; name?: string; type?: string }; why: string; isCategory?: boolean; wasSame?: boolean; role?: any; wanted?: any }[];
  notes: Note[];
  /** What is shown while it runs: phase, phaseLabel, totalTasks, completedTasks, progress, current, results, channelIdMap, roleIdMap, risks, positionDetails, rolePositionDetails. */
  job: Record<string, any>;
}
export interface Step { progress: Progress; do: Do; lines: ['log' | 'warn' | 'error', ...any[]][] }

export declare function begin(order: Order, picture: Picture): Step;
export declare function next(progress: Progress, picture: Picture, answer?: Answer | Answer[]): Step;
