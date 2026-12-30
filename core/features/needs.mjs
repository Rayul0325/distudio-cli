/**
 * What Discord asks for each feature, of the person and of the bot: the same as the paired address of the web asks today
 * (requireGuildAdmin, which is "Manage Server", and the guards of server-utils/shared/standing.mjs), without the web's
 * exception for those who run DIStudio. The gate asks for all of it before a feature runs.
 *   values: depends on what was sent or on what is there, so the gate cannot ask it and the run has to, with
 *           core/refusals.mjs and core/standing.mjs. What only one of the two needs is said so.
 *   open:   about no server, and nothing is asked in Discord
 *   each:   about all servers of the connection: the run is handed those where all of this holds
 * @typedef {{ person: string[], bot: string[], values?: string, open?: true, each?: true }} Needs
 */
const G = 'MANAGE_GUILD';
/** @param {string[]} [person] beside "Manage Server" @param {string[]} [bot] @param {string} [values] @returns {Needs} */
const asks = (person = [], bot = [], values) => ({ person: [G, ...person], bot, ...(values && { values }) });
/** @type {Needs} */
const OPEN = { person: [], bot: [], open: true };

const BELOW = 'the member stands below the person and below the bot, and is not the owner (refuseMember)';
const HANDS_OUT = 'both: every role that is newly handed out or taken, also because something saved before is switched on, is one they may give or take (newlyHanded, refuseRole: MANAGE_ROLES)';
const EACH_STEP = 'person: judgeRole and judgeChannel for every step, as core/apply.mjs does (MANAGE_CHANNELS, MANAGE_ROLES); bot: MANAGE_CHANNELS and MANAGE_ROLES for what is touched';

/** @type {Record<string, Needs>} */
export const FEATURE_NEEDS = {
  'server.list': { ...asks(), each: true },
  'server.get': asks(),
  'server.invite_link': OPEN,

  'design.read': asks(), 'design.show': asks(), 'design.view': asks(), 'design.check': asks(),
  'design.edit': asks(), 'design.template': asks(), 'design.save': asks(), 'design.open': asks(), 'design.list': asks(), 'design.remove': asks(),


  'backup.import': asks([], [], 'person: a role that a feature in the file hands out and that is not handed out now is one he may give (refuseRole: MANAGE_ROLES); otherwise it is taken out and the feature stays off; every role that is here already and that people come to more easily by coins, levels or settings of the file as well'),
  'backup.snapshot': asks(),

  'apply.plan': asks(),
  'apply.run': asks([], [], EACH_STEP),
  'apply.status': asks(), 'apply.history': asks(),
  'apply.undo': asks([], [], EACH_STEP),

  'archive.list': asks(),
  'archive.setup': asks([], ['MANAGE_CHANNELS']),
  'permission.explain': asks(),

  'member.list': asks(), 'member.get': asks(),
  'member.role': asks(['MANAGE_ROLES'], ['MANAGE_ROLES'], 'the role is one the person and the bot may touch, and giving it gives nothing the person lacks (refuseRole)'),
  'member.nick': asks([], ['MANAGE_NICKNAMES'], `person: MANAGE_NICKNAMES, or CHANGE_NICKNAME for himself; ${BELOW}`),
  'member.timeout': asks(['MODERATE_MEMBERS'], ['MODERATE_MEMBERS'], BELOW),
  'member.untimeout': asks(['MODERATE_MEMBERS'], ['MODERATE_MEMBERS'], BELOW),
  'member.kick': asks(['KICK_MEMBERS'], ['KICK_MEMBERS'], BELOW),
  'member.ban': asks(['BAN_MEMBERS'], ['BAN_MEMBERS'], BELOW),
  'member.unban': asks(['BAN_MEMBERS'], ['BAN_MEMBERS']),

  'bot.list': asks(),
  'bot.set': asks([], [], `${HANDS_OUT}; person: also every role that people come to more easily by the coins or levels he changes`),
  'bot.off': asks([], [], 'person: every role that people come to more easily by the settings that count from then on is one he may give (refuseRole: MANAGE_ROLES)'),
  'bot.deploy': asks([], [], `${HANDS_OUT}; bot: VIEW_CHANNEL and SEND_MESSAGES in the channel, MANAGE_CHANNELS for the numbers in its name, and that of the person too`),

  'settings.get': asks(),
  'settings.set': asks([], [G]),
  'automod.list': asks([], [G]),
  'automod.set': asks([], [G], 'bot: MODERATE_MEMBERS when the rule times somebody out'),
  'automod.remove': asks([], [G]),
  'welcome.get': asks([], [G]),
  'welcome.set': asks([], [G], `onboarding only. ${HANDS_OUT}; bot: MANAGE_ROLES`),

  'invite.list': asks([], [G]),
  'invite.create': asks([], [], 'both: CREATE_INSTANT_INVITE in the channel'),
  'invite.remove': asks([], [], 'both: MANAGE_GUILD, or MANAGE_CHANNELS in the channel of the invite; the bot reads the list first, and Discord asks MANAGE_GUILD for that'),
  'webhook.list': asks(['MANAGE_WEBHOOKS'], ['MANAGE_WEBHOOKS']),
  'webhook.create': asks([], [], 'both: MANAGE_WEBHOOKS in the channel'),
  'webhook.remove': asks([], [], 'both: MANAGE_WEBHOOKS in the channel of the webhook, which is one of this server that the bot sees'),
  'event.list': asks(),
  'event.set': asks([], [], 'both: to make one CREATE_EVENTS, in the channel when it has one; to change one MANAGE_EVENTS, or CREATE_EVENTS for one they made themselves'),
  'event.remove': asks([], [], 'both: MANAGE_EVENTS, or CREATE_EVENTS for one they made themselves'),
  'emoji.list': asks(),
  'emoji.add': asks(['CREATE_GUILD_EXPRESSIONS'], ['CREATE_GUILD_EXPRESSIONS']),
  'emoji.remove': asks([], [], 'both: MANAGE_GUILD_EXPRESSIONS, or CREATE_GUILD_EXPRESSIONS for one they made themselves'),

  'stats.get': asks(),
  'template.search': OPEN, 'template.get': OPEN,
  'template.publish': asks(),
  'hub.search': OPEN,
  'hub.visibility': asks(),
  'market.search': OPEN, 'community.read': OPEN,

  // For persons in the web: who may see or change what is decided where they run (server-utils/ai/own.mjs).
  'approval.list': OPEN, 'approval.give': OPEN, 'agent.key': OPEN, 'agent.gate': OPEN, 'agent.log': OPEN,
};
