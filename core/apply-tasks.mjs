/**
 * The tasks of an apply that are one request each: making, changing and deleting a channel or a role. `s` is the step
 * core/apply.mjs is in. Each is called when its turn comes, and again with the answer to what it asked for; it gives
 * what to do next, or nothing when it is through. What is thrown here ends up in the results as an error.
 */
import { CATEGORY, askedOf, changedOptions, changedSince, plainRole, plainRows, resolveOverwrites, toForumTags, toReaction, wantedRows } from './apply-compare.mjs';
import { describeChannel, describeRole } from './describe.mjs';
import { CHANNEL_FIELDS, ROLE_FIELDS } from './design-rules.mjs';
import { CHANNEL_TYPES, buildRoleColors, isLocalChannelId, permissionsToString, unknownPermissionBits } from './discord-values.mjs';
import { judgeChannel, judgeRole, refuseRole } from './standing.mjs';

export const kindOf = (c) => (c?.type === 'category' || c?.type === CATEGORY ? 'category' : 'channel');

/** What there is to do, in its order. Channels and roles of the order are named by their number in it. */
export function sortOut(s) {
  const { channels, roles, deleteChannelIds, deleteRoleIds } = s.p.order, everyoneRoleId = s.picture.id;
  const theChannels = new Map(s.picture.channels.map((c) => [c.id, c])), theRoles = new Map(s.picture.roles.map((r) => [r.id, r]));
  const tasks = [];

  for (const [n, role] of roles.entries()) {
    // Of @everyone only the permissions can be changed.
    if (role.id === 'everyone') {
      if (Array.isArray(role.permissions) && theRoles.has(everyoneRoleId)) tasks.push({ type: 'everyone_update', role: n });
    } else if (role.name === '@everyone') {
      // Another role that calls itself so is not touched and not made: nobody could tell the two apart.
      s.refuse('role_skip', 'gone', role);
    } else if (role.id.startsWith('role-')) {
      // The role of a bot is made by its bot; from here it would only be a plain one with the same name.
      if (role.managed) s.refuse('role_skip', 'roleManaged', role);
      else tasks.push({ type: 'role_create', role: n });
    } else if (!theRoles.has(role.id)) {
      s.refuse('role_skip', 'gone', role);
    } else if (!theRoles.get(role.id).managed) {
      tasks.push({ type: 'role_update', role: n });
    }
  }

  // 생성할 채널 (카테고리 먼저)
  const toCreate = [...channels.entries()].filter(([, c]) => isLocalChannelId(c.id));
  const categoriesToCreate = toCreate.filter(([, c]) => c.type === 'category');
  const channelsToCreate = toCreate.filter(([, c]) => c.type !== 'category');
  s.log(`[Sync] 생성할 카테고리: ${categoriesToCreate.length}개`, categoriesToCreate.map(([, c]) => ({ id: c.id, name: c.name })));
  s.log(`[Sync] 생성할 채널: ${channelsToCreate.length}개`, channelsToCreate.map(([, c]) => ({ id: c.id, name: c.name, type: c.type })));
  s.log('[Sync] 전체 채널 ID 목록:', channels.map((c) => c.id));
  for (const [n] of [...categoriesToCreate, ...channelsToCreate]) tasks.push({ type: 'channel_create', channel: n });

  // 수정할 채널
  for (const [n, channel] of channels.entries()) {
    if (isLocalChannelId(channel.id)) continue;
    if (theChannels.has(channel.id)) tasks.push({ type: 'channel_update', channel: n });
    else s.refuse('channel_skip', 'gone', channel);
  }

  // Deleting comes after everything that was moved out of a category, and children before their category.
  for (const c of deleteChannelIds.map((id) => theChannels.get(id)).filter(Boolean)
    .sort((a, b) => (a.type === CATEGORY) - (b.type === CATEGORY))) {
    tasks.push({ type: 'channel_delete', id: c.id, name: c.name, isCategory: c.type === CATEGORY });
  }
  for (const r of deleteRoleIds.map((id) => theRoles.get(id)).filter(Boolean)) {
    if (r.id === everyoneRoleId || r.managed) s.refuse('role_skip', 'managed', r);
    else tasks.push({ type: 'role_delete', id: r.id, name: r.name });
  }

  // 채널 순서 업데이트를 별도 태스크로 추가
  tasks.push({ type: 'channel_positions' });
  // 역할 순서 업데이트를 별도 태스크로 추가
  tasks.push({ type: 'role_positions' });
  return tasks;
}

// =====================
// 채널 삭제
// =====================
export function channelDelete(s, task, answer) {
  const { p } = s;
  if (!p.at) {
    s.label(`채널 삭제 중: ${task.name}`);
    s.log(`[Sync] 채널 삭제: ${task.name}`);
    const channelToDelete = s.channel(task.id);
    if (channelToDelete && judgeChannel(s.who(), { live: plainRows(channelToDelete), everyone: s.picture.id }).no) return s.refuse('channel_skip', 'needChannels', task);
    if (channelToDelete) {
      // Whatever still stands in a category that goes, stands outside afterwards.
      const inside = task.isCategory ? s.picture.channels.filter((c) => c.parentId === task.id && !c.thread).map((c) => c.id) : [];
      return s.write(task, { call: 'channel.delete', id: task.id, reason: 'DIStudio 동기화' }, { inside });
    }
  } else {
    if (answer.error) throw answer.error;
    s.moved(p.at.inside.map((id) => [id, null]));
    s.note('deleted', task.isCategory ? 'category' : 'channel', task.id, task.name);
  }
  s.success({ type: 'channel_delete', id: task.id, name: task.name });
}

// =====================
// 역할 삭제
// =====================
export function roleDelete(s, task, answer) {
  if (!s.p.at) {
    s.label(`역할 삭제 중: ${task.name}`);
    s.log(`[Sync] 역할 삭제: ${task.name}`);
    const roleToDelete = s.role(task.id);
    const no = roleToDelete && refuseRole(s.who(), plainRole(roleToDelete));
    if (no) return s.refuse('role_skip', no, task);
    if (roleToDelete) return s.write(task, { call: 'role.delete', id: task.id, reason: 'DIStudio 동기화' });
  } else {
    if (answer.error) throw answer.error;
    s.note('deleted', 'role', task.id, task.name);
  }
  s.success({ type: 'role_delete', id: task.id, name: task.name });
}

// =====================
// @everyone
// =====================
export function everyoneUpdate(s, task, answer) {
  if (s.p.at) {
    if (answer.error) throw answer.error;
    s.note('everyone');
    return s.success({ type: 'role_update', id: 'everyone', name: '@everyone' });
  }
  const live = s.role(s.picture.id);
  const same = (names) => (BigInt(permissionsToString(names)) | unknownPermissionBits(live.permissions)) === BigInt(live.permissions);
  if (same(task.role.permissions)) return;
  const found = changedSince(task.role.was, describeRole(live), ROLE_FIELDS, task.role);
  if (found) return s.refuseChanged('role_skip', { id: 'everyone', name: '@everyone' }, found);
  const { no, without } = judgeRole(s.who(), plainRole(live), task.role.permissions);
  const everyone = { id: 'everyone', name: '@everyone' };
  if (no) return s.refuse('role_skip', no, everyone);
  if (without.length) s.refuse('role_skip', 'roleBeyondYou', everyone, without);
  const names = task.role.permissions.filter((p) => !without.includes(p));
  if (same(names)) return;
  const next = BigInt(permissionsToString(names)) | unknownPermissionBits(live.permissions);
  s.label('@everyone 권한 수정 중');
  return s.write(task, { call: 'role.edit', id: s.picture.id, options: { permissions: next.toString(), reason: 'DIStudio 동기화' } });
}

// =====================
// 역할 생성
// =====================
export function roleCreate(s, task, answer) {
  if (s.p.at) {
    if (answer.error) throw answer.error;
    s.p.job.roleIdMap = { ...s.p.job.roleIdMap, [task.role.id]: answer.id };
    s.note('made', 'role', answer.id, answer.name);
    s.log(`[Sync] 역할 생성 완료: ${task.role.name} -> ${answer.id}`);
    return s.success({ type: 'role_create', id: task.role.id, name: task.role.name, newId: answer.id });
  }
  s.label(`역할 생성 중: ${task.role.name}`);
  s.log(`[Sync] 역할 생성: ${task.role.name}`);

  const createColors = buildRoleColors(task.role, null, s.has('ENHANCED_ROLE_COLORS'));

  const { no, without } = judgeRole(s.who(), null, task.role.permissions ?? []);
  if (no) return s.refuse('role_skip', no, task.role);
  if (without.length) s.refuse('role_skip', 'roleBeyondYou', task.role, without);
  const permValue = permissionsToString((task.role.permissions ?? []).filter((p) => !without.includes(p)));

  return s.write(task, {
    call: 'roles.create',
    options: {
      name: task.role.name,
      colors: {
        primaryColor: createColors.primaryColor,
        ...(createColors.secondaryColor != null && { secondaryColor: createColors.secondaryColor }),
        ...(createColors.tertiaryColor != null && { tertiaryColor: createColors.tertiaryColor }),
      },
      hoist: task.role.hoist || false,
      mentionable: task.role.mentionable || false,
      // Without this Discord gives a new role what @everyone may do; "no permission" has to be said.
      permissions: permValue,
      ...(task.role.unicodeEmoji && s.has('ROLE_ICONS') && { unicodeEmoji: task.role.unicodeEmoji }),
      reason: 'DIStudio 동기화',
    },
  });
}

// =====================
// 역할 수정
// =====================
export function roleUpdate(s, task, answer) {
  const { at } = s.p;
  if (at) {
    if (answer.error?.code === 50013) {
      s.log(`[Sync] 역할 '${task.role.name}' 수정 스킵 (권한 부족)`);
      return s.refuse('role_skip', 'noPermission', task.role);
    }
    if (answer.error) throw answer.error;
    if (!task.wasSame) s.note('changed', 'role', task.role.id, task.role.name ?? at.was, { was: at.was });
    return s.success({ type: 'role_update', id: task.role.id, name: task.role.name });
  }
  s.label(`역할 수정 중: ${task.role.name}`);
  s.log(`[Sync] 역할 수정: ${task.role.name}`);

  const roleToEdit = s.role(task.role.id);
  if (!roleToEdit) return s.log(`[Sync] 역할을 찾을 수 없음: ${task.role.id}`);

  if (task.role.was) {
    const now = describeRole(roleToEdit), asked = askedOf(task.role), found = changedSince(task.role.was, now, ROLE_FIELDS, asked);
    if (found) return s.refuseChanged('role_skip', { id: task.role.id, name: now.name }, found);
    const { was } = task.role, leave = s.p.order.unread.includes(s.p.tasks[s.p.index].role) && (typeof was !== 'object' || 'permissions' in was);
    task.role = { ...now, ...asked };
    if (leave) delete task.role.permissions;
  }

  // Whoever may not touch it, or may not give all of it, is told; an unchanged role is nobody's business.
  if (!s.sameRole(roleToEdit, task.role)) {
    const { no, without } = judgeRole(s.who(), plainRole(roleToEdit), task.role.permissions);
    if (no) return s.refuse('role_skip', no, task.role);
    if (without.length) {
      s.refuse('role_skip', 'roleBeyondYou', task.role, without);
      task.role = { ...task.role, permissions: task.role.permissions.filter((p) => !without.includes(p)) };
      if (s.sameRole(roleToEdit, task.role)) return;
    }
  } else if (refuseRole(s.who(), plainRole(roleToEdit))) {
    return s.success({ type: 'role_update', id: task.role.id, name: task.role.name, skipped: true });
  }

  // 봇 역할보다 높은 위치의 역할은 수정 불가
  if (s.picture.botTop !== null && roleToEdit.position >= s.picture.botTop) {
    s.log(`[Sync] 역할 '${task.role.name}' 스킵 (봇보다 높은 위치)`);
    // Nothing to say when nothing was going to change.
    if (!s.sameRole(roleToEdit, task.role)) s.refuse('role_skip', 'aboveBot', task.role);
    return;
  }

  // skipUnchanged 모드에서 역할 변경사항 없으면 스킵
  const nextColors = buildRoleColors(task.role, roleToEdit.colors, s.has('ENHANCED_ROLE_COLORS'));
  if (s.p.order.skipUnchanged && s.sameRole(roleToEdit, task.role)) return s.success({ type: 'role_update', id: task.role.id, name: task.role.name, skipped: true });

  const editOptions = {
    name: task.role.name,
    hoist: task.role.hoist,
    mentionable: task.role.mentionable,
    reason: 'DIStudio 동기화',
  };

  // Always send `colors` (never legacy `color`) so gradients survive.
  // Without ENHANCED_ROLE_COLORS a non-null secondary/tertiary is
  // rejected and nulls would erase a gradient Discord keeps for when
  // the boosts come back, so only the primary color is written.
  if (s.has('ENHANCED_ROLE_COLORS')) {
    editOptions.colors = nextColors;
  } else if (nextColors.primaryColor !== roleToEdit.colors.primaryColor) {
    editOptions.colors = { primaryColor: nextColors.primaryColor };
  }

  // 권한 업데이트
  if (task.role.permissions) {
    const permVal = permissionsToString(task.role.permissions);
    editOptions.permissions = (BigInt(permVal) | unknownPermissionBits(roleToEdit.permissions)).toString(); // FIX: empty-array sync was previously ignored, preventing "remove all permissions" intent
  }

  if (task.role.unicodeEmoji !== undefined && s.has('ROLE_ICONS')) editOptions.unicodeEmoji = task.role.unicodeEmoji || null;

  // "Everything again" writes also what is as it should be; that is no change.
  task.wasSame = s.sameRole(roleToEdit, task.role);
  return s.write(task, { call: 'role.edit', id: task.role.id, options: editOptions }, { was: roleToEdit.name });
}

// =====================
// 채널 생성
// =====================
export function channelCreate(s, task, answer) {
  const { p } = s;
  if (p.at) {
    if (answer.error) throw answer.error;
    p.job.channelIdMap = { ...p.job.channelIdMap, [task.channel.id]: answer.id };
    s.note('made', kindOf(task.channel), answer.id, answer.name ?? task.channel.name);
    p.newcomers = [...p.newcomers, answer.id];
    s.log(`[Sync] 채널 생성 완료: ${task.channel.name} -> ${answer.id}`);
    return s.success({ type: 'channel_create', id: task.channel.id, name: task.channel.name, newId: answer.id });
  }
  s.label(`채널 생성 중: ${task.channel.name}`);
  s.log(`[Sync] 채널 생성: ${task.channel.name} (${task.channel.type})`);

  const parentId = p.job.channelIdMap[task.channel.parentId] || task.channel.parentId;
  const newRows = task.channel.permissionOverwrites ?? [];
  const { no } = judgeChannel(s.who(), {
    live: null, parent: parentId && s.isCategoryHere(parentId) ? plainRows(s.channel(parentId)) : null,
    rows: wantedRows(newRows, s.picture.id, p.job.roleIdMap), everyone: s.picture.id,
  });
  if (no) return s.refuse('channel_skip', no, task.channel);
  // Its category could not be made: outside it the channel might be open to everyone.
  if (parentId && !s.isCategoryHere(parentId)) {
    throw Object.assign(new Error('카테고리를 만들지 못해 채널도 만들지 않았어요'), { reasonCode: 'noParent' });
  }

  const channelType = CHANNEL_TYPES[task.channel.type] ?? 0;

  const createOptions = {
    name: task.channel.name,
    type: channelType,
    parent: parentId || undefined,
    topic: task.channel.topic || undefined,
    nsfw: task.channel.nsfw || false,
    reason: 'DIStudio 동기화',
  };

  // 음성 채널 설정
  if (task.channel.type === 'voice' || task.channel.type === 'stage') {
    createOptions.bitrate = task.channel.bitrate || 64000;
    createOptions.userLimit = task.channel.userLimit || 0;
    // R2-3: rtc_region 생성 시점에도 적용
    if (task.channel.rtcRegion !== undefined) {
      createOptions.rtcRegion = task.channel.rtcRegion || null;
    }
    if (task.channel.type === 'voice' && task.channel.videoQualityMode !== undefined) {
      createOptions.videoQualityMode = task.channel.videoQualityMode === 'full' ? 2 : 1;
    }
  }

  // 텍스트 채널 설정
  if (task.channel.type === 'text' || task.channel.type === 'announcement') {
    createOptions.rateLimitPerUser = task.channel.rateLimitPerUser || 0;
  }

  // Forum/Media 고급 설정 (생성 시점에 적용)
  if (task.channel.type === 'forum' || task.channel.type === 'media') {
    if (task.channel.defaultAutoArchiveDuration !== undefined) {
      createOptions.defaultAutoArchiveDuration = task.channel.defaultAutoArchiveDuration;
    }
    if (task.channel.defaultThreadRateLimitPerUser !== undefined) {
      createOptions.defaultThreadRateLimitPerUser = task.channel.defaultThreadRateLimitPerUser;
    }
    if (task.channel.defaultSortOrder !== undefined) {
      createOptions.defaultSortOrder = task.channel.defaultSortOrder;
    }
    if (task.channel.type === 'forum' && task.channel.defaultForumLayout !== undefined) {
      createOptions.defaultForumLayout = task.channel.defaultForumLayout;
    }
    if (task.channel.defaultReactionEmoji !== undefined) {
      createOptions.defaultReactionEmoji = toReaction(task.channel.defaultReactionEmoji) ?? undefined;
    }
    if (task.channel.availableTags !== undefined) {
      createOptions.availableTags = toForumTags(task.channel.availableTags);
    }
  }

  // 권한 덮어쓰기
  // An empty list is said too: without one Discord gives a new channel the permissions of its category.
  if (Array.isArray(task.channel.permissionOverwrites)) {
    const { rows, unknown } = resolveOverwrites(task.channel.permissionOverwrites, { guildId: s.picture.id, hasRole: s.rolesHere(), roleIdMap: p.job.roleIdMap });
    if (unknown) return s.refuse('channel_skip', 'rowUnknown', task.channel);
    createOptions.permissionOverwrites = rows;
  }

  s.log('[Sync] 채널 생성 옵션:', JSON.stringify(createOptions, null, 2));
  return s.write(task, { call: 'channels.create', options: createOptions });
}

// =====================
// 채널 수정
// =====================
export function channelUpdate(s, task, answer) {
  const { p } = s, { archiveId } = p.atFirst;
  if (p.at) return channelUpdated(s, task, answer);
  s.label(`채널 수정 중: ${task.channel.name}`);
  s.log(`[Sync] 채널 수정: ${task.channel.name} (ID: ${task.channel.id})`);

  const channelToEdit = s.channel(task.channel.id);
  if (!channelToEdit) return s.log(`[Sync] 채널을 찾을 수 없음: ${task.channel.id}`);
  if (channelToEdit.hidden) return s.refuse('channel_skip', 'hidden', task.channel);

  const everyoneRows = (rows) => (rows ?? []).map((o) => (o.id === s.picture.id ? { ...o, id: 'everyone' } : o));
  const realRows = (rows) => (Array.isArray(rows) ? rows : []).map((o) => ({ ...o, id: o?.id === s.picture.id ? 'everyone' : p.job.roleIdMap[o?.id] || o?.id }));
  const asked = askedOf(task.channel);
  if (task.channel.was) {
    const now = describeChannel(channelToEdit);
    const found = changedSince(
      { ...task.channel.was, ...('parentId' in task.channel.was && { parentId: s.realParent(task.channel.was.parentId) }), ...('permissionOverwrites' in task.channel.was && { permissionOverwrites: realRows(task.channel.was.permissionOverwrites) }) },
      { ...now, permissionOverwrites: everyoneRows(now.permissionOverwrites) }, CHANNEL_FIELDS,
      { ...asked, parentId: s.realParent(asked.parentId), permissionOverwrites: realRows(asked.permissionOverwrites) },
    );
    if (found) { s.leave(task.channel.id); return s.refuseChanged('channel_skip', { id: task.channel.id, name: now.name }, found); }
  }

  const editOptions = {
    ...(asked.name !== undefined && { name: asked.name }),
    reason: 'DIStudio 동기화',
  };

  // 부모 카테고리 변경
  if (asked.parentId !== undefined) {
    const newParentId = p.job.channelIdMap[asked.parentId] || asked.parentId;
    if (newParentId && !s.isCategoryHere(newParentId)) {
      throw Object.assign(new Error('카테고리를 만들지 못해 옮기지 않았어요'), { reasonCode: 'noParent' });
    }
    editOptions.parent = newParentId || null;
  }

  // 텍스트 채널 설정
  if (channelToEdit.type === 0 || channelToEdit.type === 5) {
    if (asked.topic !== undefined) editOptions.topic = asked.topic;
    if (asked.nsfw !== undefined) editOptions.nsfw = asked.nsfw;
    if (asked.rateLimitPerUser !== undefined) {
      editOptions.rateLimitPerUser = asked.rateLimitPerUser;
    }
  }

  // 음성 채널 설정
  if (channelToEdit.type === 2 || channelToEdit.type === 13) {
    if (asked.bitrate !== undefined)
      editOptions.bitrate = asked.bitrate;
    if (asked.userLimit !== undefined)
      editOptions.userLimit = asked.userLimit;
    // R2-3: rtc_region (voice/stage), video_quality_mode (voice만)
    if (asked.rtcRegion !== undefined) {
      editOptions.rtcRegion = asked.rtcRegion || null;
    }
    if (channelToEdit.type === 2 && asked.videoQualityMode !== undefined) {
      // Discord API: 1=AUTO, 2=FULL
      editOptions.videoQualityMode = asked.videoQualityMode === 'full' ? 2 : 1;
    }
  }

  // B5-2: Forum / Media 고급 설정 (Discord type 15=forum, 16=media)
  if (channelToEdit.type === 15 || channelToEdit.type === 16) {
    if (asked.topic !== undefined) editOptions.topic = asked.topic;
    if (asked.nsfw !== undefined) editOptions.nsfw = asked.nsfw;
    if (asked.defaultAutoArchiveDuration !== undefined) {
      editOptions.defaultAutoArchiveDuration = asked.defaultAutoArchiveDuration;
    }
    if (asked.defaultThreadRateLimitPerUser !== undefined) {
      editOptions.defaultThreadRateLimitPerUser = asked.defaultThreadRateLimitPerUser;
    }
    if (asked.defaultSortOrder !== undefined) {
      editOptions.defaultSortOrder = asked.defaultSortOrder;
    }
    if (channelToEdit.type === 15 && asked.defaultForumLayout !== undefined) {
      editOptions.defaultForumLayout = asked.defaultForumLayout;
    }
    const reaction = toReaction(asked.defaultReactionEmoji);
    // The editor cannot take a reaction away; "none" only means that it was not told about one.
    if (reaction) editOptions.defaultReactionEmoji = reaction;
    if (asked.availableTags !== undefined) {
      editOptions.availableTags = toForumTags(asked.availableTags, channelToEdit.availableTags);
    }
  }

  // An empty list takes every row away; no list at all leaves them alone.
  if (Array.isArray(asked.permissionOverwrites)) {
    const { rows, unknown } = resolveOverwrites(asked.permissionOverwrites, { guildId: s.picture.id, hasRole: s.rolesHere(), roleIdMap: p.job.roleIdMap, current: channelToEdit.rows });
    if (unknown) { s.leave(task.channel.id); return s.refuse('channel_skip', 'rowUnknown', task.channel); }
    editOptions.permissionOverwrites = rows;
  }

  let changes = changedOptions(channelToEdit, editOptions);
  const parentThen = editOptions.parent && editOptions.parent !== channelToEdit.parentId ? s.channel(editOptions.parent) : null;
  const verdict = judgeChannel(s.who(), {
    live: plainRows(channelToEdit), parent: parentThen && plainRows(parentThen),
    rows: changes.includes('permissionOverwrites') ? wantedRows(asked.permissionOverwrites, s.picture.id, p.job.roleIdMap) : undefined, everyone: s.picture.id,
  });
  // What was counted as staying stays, also when by now it could be written.
  if (Object.hasOwn(p.kept, task.channel.id) && !verdict.no && changes.includes('permissionOverwrites')) verdict.rows ??= p.kept[task.channel.id];
  if (verdict.no) {
    s.leave(task.channel.id);
    if (changes.length) s.refuse('channel_skip', verdict.no, task.channel);
    else s.success({ type: 'channel_update', id: task.channel.id, name: task.channel.name, skipped: true });
    return;
  }
  if (verdict.rows) {
    s.refuse('channel_skip', verdict.rows, task.channel);
    delete editOptions.permissionOverwrites;
    changes = changedOptions(channelToEdit, editOptions);
    if (changes.length === 0) return;
  }
  if (p.order.skipUnchanged && changes.length === 0) return s.success({ type: 'channel_update', id: task.channel.id, name: task.channel.name, skipped: true });

  const from = channelToEdit.parentId ?? null, was = channelToEdit.name;
  task.wanted = { options: editOptions, changes, was };
  // Never locked to the new category in passing: the permissions are written by name, above, or stay.
  const request = { call: 'channel.edit', id: channelToEdit.id, options: { ...editOptions, lockPermissions: false } };
  const at = { from, kind: kindOf(channelToEdit) };
  // Into the archive: what it was is written down first, or its permissions would be gone for good.
  if (archiveId && editOptions.parent === archiveId && from !== archiveId) {
    const raw = (c) => c && { id: c.id, name: c.name, permission_overwrites: c.rows.map((o) => ({ id: o.id, type: o.type, allow: o.allow, deny: o.deny })) };
    p.at = { ...at, stage: 'remember', task: s.ofTask(task), request };
    return { keep: { remember: { channel: { ...raw(channelToEdit), parent_id: from }, parent: from && raw(s.channel(from)) } } };
  }
  return s.write(task, request, at);
}

/** The channel was edited, or what comes before or after that is written down. */
function channelUpdated(s, task, answer) {
  const { p } = s, { archiveId } = p.atFirst, { stage, from, kind, request } = p.at, { options, changes, was } = task.wanted, { id } = task.channel;
  if (stage === 'remember') return s.write(task, request, { from, kind });
  if (stage !== 'forget') {
    if (answer.error) throw answer.error;
    if (archiveId && options.parent === archiveId && from !== archiveId) s.note('archived', id, was);
    else if (changes.length) s.note('changed', kind, id, options.name ?? was, { was, fields: changes });
    if (options.parent !== undefined && options.parent !== from) p.newcomers = [...p.newcomers, id];
    if (archiveId && from === archiveId && options.parent !== undefined && options.parent !== archiveId) {
      p.at = { ...p.at, stage: 'forget' };
      return { keep: { forget: id } };
    }
  }
  s.success({ type: 'channel_update', id, name: task.channel.name, changes });
}
