/**
 * What the gate cannot tell from the name of a feature: whether a call is risky, by the names of
 * core/features/risky-when.mjs, and how many of a share it takes, by feature. Each is asked with the values that were sent
 * and what the gate knows (`seen` in gate.mjs). Only `false` says that something is not risky.
 */
import { draftPoints } from './limits.mjs';
import { nowFor } from './acting.mjs';
import { changeOf, lostWith } from './bot-change.mjs';
import { allThatComes, comesByRole } from './bot-places.mjs';
import { isRefusal } from './errors.mjs';
import { deletesIn, needsYes, noPlan } from './plan.mjs';
import { isRisky, onboardingAfter, reachOf } from './reach.mjs';

/** The plan of this very connection for this server. One of somebody else looks like one that never was. */
export async function planOf({ server, plan: id }, { who, ports }) {
  const plan = await ports.plans.get(id, who.connectionId);
  return plan && plan.guildId === server ? plan : null;
}

/** Has this connection started this plan before? Then the call is only told its number: nobody is asked, no share is taken, and the plan may have ended. */
const startedBefore = async ({ server, plan }, { who, ports }) => !!(await ports.applies.startedBy?.(server, plan, who.connectionId));

/** What bot.set or bot.deploy would do; only the second has no `remove` and no `on`, and always switches on. */
const botChange = async (feature, params, facts) => changeOf(params, await nowFor(feature, params, facts), { deploy: feature === 'bot.deploy' });
/** A call that cannot be done has nothing to be allowed: the same refusal ends it when its shares are counted. */
const orNone = async (work) => { try { return await work; } catch (e) { if (isRefusal(e)) return null; throw e; } };

export const rules = {
  async botHandsOutOrRemoves(params, facts, feature) { return (await orNone(botChange(feature, params, facts)))?.risky ?? false; },
  async onboardingHandsOut(params, facts) { return params.onboarding ? onboardingAfter(params.onboarding, (await nowFor('welcome.set', params, facts)).onboarding).handsOut : false; },
  async roleIsRisky(params, facts) { const now = await nowFor('member.role', params, facts); return isRisky(reachOf(params, now)) || allThatComes(comesByRole(params, now)).length > 0; },
  /** The hour is counted again now: other plans may have been applied since this one was made. And once more with the start itself (core/features/apply.mjs). */
  async planIsRisky(params, facts) {
    if (await startedBefore(params, facts)) return false;
    const plan = await planOf(params, facts);
    // Without a plan there is nothing to be allowed, and `counts` ends the call.
    return plan ? needsYes(plan, await facts.ports.applies.changedLately(params.server)).length > 0 : false;
  },
  /** What cannot be undone at all is refused by the run. */
  async undoIsRisky({ server, apply }, { who, ports }) { const it = await ports.undoing(server, apply, who); return it.refused ? false : it.work.reasons.length > 0; },
};

/** By how large the draft is, looked up without reading it. */
const draftRead = (weight) => async ({ draft }, { ports, who }) => ({ read: draftPoints(await ports.drafts.size(draft, who.userId) ?? 0, weight) });

export const counts = {
  ...Object.fromEntries(['design.open', 'design.show', 'design.view', 'design.check', 'permission.explain'].map((name) => [name, draftRead(1)])),
  ...Object.fromEntries(['design.edit', 'design.template', 'design.save', 'apply.plan'].map((name) => [name, draftRead(2.5)])),
  async 'bot.set'(params, facts) { return { delete: (await botChange('bot.set', params, facts)).removed.length }; },
  async 'bot.off'(params, facts) { return { delete: lostWith(params, (await nowFor('bot.off', params, facts)).saved) }; },
  async 'bot.deploy'(params, facts) { return { delete: (await botChange('bot.deploy', params, facts)).removed.length }; },
  /** What one has done himself a moment ago and holds nothing is taken back freely; everything else that goes is a deletion like any other. */
  async 'apply.undo'({ server, apply }, { who, ports }) {
    const it = await ports.undoing(server, apply, who); if (it.refused) return { delete: 0 };
    const { goes, used } = it.work, all = ports.applies.fresh(it.record, who.connectionId) ? used : goes; return { delete: all.channels.length + all.roles.length };
  },
  async 'apply.run'(params, facts) {
    if (await startedBefore(params, facts)) return { delete: 0 };
    const plan = await planOf(params, facts);
    if (!plan) throw noPlan();
    return { delete: deletesIn(plan) };
  },
};
