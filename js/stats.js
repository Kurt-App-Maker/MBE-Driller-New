// Subtopic status computation + dashboard aggregation.
// Thresholds are tunable constants (no real-world calibration data yet).

export const THRESHOLDS = {
  MIN_ATTEMPTS_FOR_STATUS: 3,
  RED_MAX_ACCURACY: 0.6,
  ORANGE_MAX_ACCURACY: 0.75,
};

export const STATUS = {
  UNTESTED: "untested",
  RED: "red",
  ORANGE: "orange",
  GREEN: "green",
};

function statusFromAccuracy(accuracy, attemptCount) {
  if (attemptCount < THRESHOLDS.MIN_ATTEMPTS_FOR_STATUS) return STATUS.UNTESTED;
  if (accuracy < THRESHOLDS.RED_MAX_ACCURACY) return STATUS.RED;
  if (accuracy < THRESHOLDS.ORANGE_MAX_ACCURACY) return STATUS.ORANGE;
  return STATUS.GREEN;
}

/**
 * @param {Array} attempts - all attempt records
 * @param {Array<{subject,subtopic,tier}>} allSubtopics - full taxonomy list
 * @returns {Map<string, object>} keyed by `${subject}::${subtopic}`
 */
export function computeSubtopicSummary(attempts, allSubtopics) {
  const map = new Map();
  for (const { subject, subtopic, tier } of allSubtopics) {
    map.set(`${subject}::${subtopic}`, {
      subject,
      subtopic,
      tier,
      attemptCount: 0,
      correctCount: 0,
      guessedCount: 0,
      accuracy: null,
      status: STATUS.UNTESTED,
    });
  }
  for (const a of attempts) {
    const key = `${a.subject}::${a.subtopic}`;
    const entry = map.get(key);
    if (!entry) continue; // stale/unknown subtopic, ignore
    entry.attemptCount += 1;
    if (a.result === "Y") entry.correctCount += 1;
    if (a.guessed) entry.guessedCount += 1;
  }
  for (const entry of map.values()) {
    if (entry.attemptCount > 0) {
      entry.accuracy = entry.correctCount / entry.attemptCount;
    }
    entry.status = statusFromAccuracy(entry.accuracy ?? 0, entry.attemptCount);
    // A subtopic with any guessed (even if currently green) is a flagged
    // review target — treat as at-least-orange for selection weighting.
    entry.flagged = entry.guessedCount > 0 && entry.status !== STATUS.RED;
  }
  return map;
}

export function weakestSubtopics(summaryMap, n = 5) {
  return [...summaryMap.values()]
    .filter((e) => e.attemptCount >= THRESHOLDS.MIN_ATTEMPTS_FOR_STATUS)
    .sort((a, b) => a.accuracy - b.accuracy)
    .slice(0, n);
}

export function strongestSubtopics(summaryMap, n = 5) {
  return [...summaryMap.values()]
    .filter((e) => e.attemptCount >= THRESHOLDS.MIN_ATTEMPTS_FOR_STATUS)
    .sort((a, b) => b.accuracy - a.accuracy)
    .slice(0, n);
}

export function overconfidentMisses(attempts) {
  return attempts.filter((a) => a.result === "N" && (a.confidence ?? 0) >= 7);
}

export function subjectBreakdown(attempts) {
  const map = new Map();
  for (const a of attempts) {
    if (!map.has(a.subject)) map.set(a.subject, { subject: a.subject, attempts: 0, correct: 0 });
    const e = map.get(a.subject);
    e.attempts += 1;
    if (a.result === "Y") e.correct += 1;
  }
  for (const e of map.values()) e.accuracy = e.attempts ? e.correct / e.attempts : null;
  return [...map.values()].sort((a, b) => b.attempts - a.attempts);
}

export function overallScore(attempts) {
  const total = attempts.length;
  const correct = attempts.filter((a) => a.result === "Y").length;
  return { total, correct, accuracy: total ? correct / total : null };
}
