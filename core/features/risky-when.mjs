/**
 * When a feature that changes something is risky, so that the owner of the server has to say yes. Each rule needs to know
 * more than what was sent (what is saved now, which plan it is, what a role may do), and that is there only once these
 * features run. Until a rule is written, and whenever it cannot be told, the feature counts as risky.
 */
export const RISKY_WHEN = {
  /** Needs the settings saved now, of all channels (core/bot-change.mjs): also switching on or posting saved settings hands out what is in them. What of the rest is surely harmless stands in core/bot-effects.mjs. */
  botHandsOutOrRemoves: '역할을 나눠 주거나, 역할을 파는 상점의 코인이나 레벨을 더 쉽게 얻게 하거나, 상점 물건·명령어·유튜브 알림을 지우거나, 사람들의 글과 방을 다룰 때(메시지 거르기, 메시지 기록, 티켓 담당 역할, 생기는 음성 채널, 글 읽어 주기)',
  /** Needs the stored plan and what the server is now: core/danger.mjs, deletions, more than 20 things at once or 60 in an hour. */
  planIsRisky: '채널이나 역할을 지우거나, 위험한 권한이 생기거나, 닫힌 채널이 열리거나, 한 번에 많이 바꿀 때',
  /** Needs the stored apply and what the server is now. */
  undoIsRisky: '글이 있는 채널이 사라지거나, 위험한 권한이 다시 생기거나, 닫힌 채널이 열릴 때',
  /** Needs what the role may do now: RISKY in core/danger.mjs. */
  roleIsRisky: '위험한 권한이 든 역할을 주거나, 닫힌 채널이 열릴 때',
  /** Needs the onboarding as it is now: answers that hand out a role they did not hand out before. */
  onboardingHandsOut: '온보딩이 역할을 나눠 줄 때',
};
