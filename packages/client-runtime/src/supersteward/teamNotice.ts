/** How the team's service starts what it says into a front desk conversation. */
const TEAM_NOTICE_PREFIX = "【团队通知】";

/** The part of a team notice meant for the customer: its first line, without the marker. */
export function teamNoticeText(text: string): string | null {
  if (!text.startsWith(TEAM_NOTICE_PREFIX)) return null;
  return text.slice(TEAM_NOTICE_PREFIX.length).split("\n", 1)[0]!.trim();
}
