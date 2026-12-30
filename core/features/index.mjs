/** Every feature there is, by group. */
import agent from './agent.mjs';
import apply from './apply.mjs';
import approval from './approval.mjs';
import archive from './archive.mjs';
import automod from './automod.mjs';
import backup from './backup.mjs';
import bot from './bot.mjs';
import community from './community.mjs';
import design from './design.mjs';
import emoji from './emoji.mjs';
import event from './event.mjs';
import hub from './hub.mjs';
import invite from './invite.mjs';
import log from './log.mjs';
import market from './market.mjs';
import member from './member.mjs';
import permission from './permission.mjs';
import server from './server.mjs';
import settings from './settings.mjs';
import stats from './stats.mjs';
import template from './template.mjs';
import webhook from './webhook.mjs';
import welcome from './welcome.mjs';

/** @typedef {import('./declare.mjs').Feature} Feature */
export const GROUPS = [server, design, backup, apply, archive, permission, member, bot, settings, automod, welcome, invite, webhook, event, emoji, stats, log, template, hub, market, community, approval, agent];
/** @type {Feature[]} */
export const FEATURES = GROUPS.flatMap((g) => g.features);

const byName = new Map(FEATURES.map((f) => [f.name, f]));
/** @param {string} name */
export const findFeature = (name) => byName.get(name);
