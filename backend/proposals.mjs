import { romeParts, romeStart } from "./calendar.mjs";
const DAY = 86400000;
function policy(env = {}) {
  if (
    Number(env.PROPOSAL_LIMIT ?? 6) !== 6 ||
    (env.PROPOSAL_LIMIT_SCOPE ?? "account") !== "account" ||
    (env.PROPOSAL_PERIOD ?? "calendar_week") !== "calendar_week"
  )
    throw Object.assign(new Error("Configurazione della quota settimanale non valida."), { status: 503 });
  return { limit: 6, scope: "account", period: "calendar_week", timezone: "Europe/Rome" };
}
function weekBounds(now = new Date()) {
  const p = romeParts(now),
    date = new Date(Date.UTC(+p.year, +p.month - 1, +p.day));
  const monday = date.getTime() - ((date.getUTCDay() + 6) % 7) * DAY;
  return {
    starts_at: romeStart(new Date(monday).toISOString().slice(0, 10), 0),
    ends_at: romeStart(new Date(monday + 7 * DAY).toISOString().slice(0, 10), 0),
  };
}
function condition(env, participantId, now) {
  const p = policy(env),
    week = weekBounds(now);
  return {
    sql: "(SELECT COUNT(*) FROM audit WHERE action='/propose' AND created_at>=? AND created_at<? AND participant_id=?)<?",
    values: [week.starts_at, week.ends_at, participantId, p.limit],
  };
}
async function usage(env, participantId, now = new Date()) {
  const p = policy(env),
    week = weekBounds(now);
  const row = await env.DB.prepare(
    "SELECT COUNT(*) AS used FROM audit WHERE action='/propose' AND created_at>=? AND created_at<? AND participant_id=?",
  )
    .bind(week.starts_at, week.ends_at, participantId)
    .first();
  return {
    ...p,
    week_start: week.starts_at,
    week_end: week.ends_at,
    used: row.used,
    remaining: Math.max(0, p.limit - row.used),
    next_available_at: row.used >= p.limit ? week.ends_at : null,
  };
}
export default { policy, condition, usage, weekBounds };
