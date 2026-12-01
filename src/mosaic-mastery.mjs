// A larger score means the word needs more learning. This is an estimate,
// not a direct measure of reading comprehension or practical language use.
export function learningNeedWeight(word, stats = {}, schedule = null) {
  const total = Math.max(0, Number(stats.total) || 0);
  if (total === 0) {
    if (word.status === "known") return 3;
    if (word.status === "learning") return 11;
    return 15; // New and never practiced: the largest category.
  }

  const good = Math.min(total, Math.max(0, Number(stats.good) || 0));
  const hard = Math.min(total - good, Math.max(0, Number(stats.hard) || 0));
  const allQuality = (good + hard * 0.35) / total;
  const events = Array.isArray(stats.events) ? stats.events : [];
  const recent = [...events].filter(e => Number.isFinite(e.time))
    .sort((a, b) => b.time - a.time).slice(0, 5);
  const recentQuality = recent.length
    ? recent.reduce((sum, event) => sum + (event.grade === "good" ? 1 : event.grade === "hard" ? 0.35 : 0), 0) / recent.length
    : allQuality;

  // SRS evidence grows with repeated successful reviews, not one lucky guess.
  const streak = Math.max(0, Number(schedule?.streak) || 0);
  const interval = Math.max(0, Number(schedule?.interval_days) || 0);
  const maturity = 0.4 * allQuality + 0.3 * recentQuality
    + 0.15 * Math.min(1, streak / 5)
    + 0.15 * Math.min(1, interval / 21);
  const evidence = Math.min(1, total / 6);
  const mastery = maturity * evidence;

  let need = 14.5 - 12 * mastery;
  // Explicitly marking a word as known can reduce its visual priority,
  // but recent failed reviews still keep it larger than well-mastered words.
  if (word.status === "known") need = Math.min(need, 6);
  if (recent[0]?.grade === "again") need += 0.7;
  return Math.max(2.5, Math.min(14.8, need));
}


// A deliberately conservative estimate, using only assessed SRS and test results.
// Manually setting Novo/Učim/Znam does NOT manufacture learning progress.
export function learningProgressPercent(stats = {}, schedule = null) {
  const total = Math.max(0, Number(stats.total) || 0);
  if (!total) return 0;
  const good = Math.min(total, Math.max(0, Number(stats.good) || 0));
  const hard = Math.min(total - good, Math.max(0, Number(stats.hard) || 0));
  const allQuality = (good + 0.35 * hard) / total;
  const events = Array.isArray(stats.events) ? stats.events : [];
  const recent = events.filter(e => Number.isFinite(e.time)).sort((a,b)=>b.time-a.time).slice(0,5);
  const recentQuality = recent.length
    ? recent.reduce((sum, e)=>sum+(e.grade==="good"?1:e.grade==="hard"?0.35:0),0)/recent.length
    : allQuality;
  const streak = Math.max(0, Number(schedule?.streak) || 0);
  const interval = Math.max(0, Number(schedule?.interval_days) || 0);
  const quality = 0.4 * allQuality + 0.3 * recentQuality
    + 0.15 * Math.min(1, streak / 5) + 0.15 * Math.min(1, interval / 21);
  const evidence = Math.min(1, total / 6);
  return Math.max(0, Math.min(99, Math.round(quality * evidence * 100)));
}
