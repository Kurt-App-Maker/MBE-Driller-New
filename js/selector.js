// Adaptive question-selection engine — ports the florida-bar-mbe skill's
// algorithm (SKILL.md "Delivering Question Sets") into code.
//
// Priority for picking subtopics: (1) red, (2) never-tested / under-covered,
// (3) orange (including "flagged" green subtopics with a past guess),
// (4) everything else, tier-weighted. Coverage guarantee: until every
// subtopic has >=3 attempts, sets include untested-subtopic questions.
// Caps: no subtopic appears more than twice in a mixed set; mixed sets
// span >=5 subjects when the set is large enough to allow it.

import { SUBJECTS, allSubtopics } from "./taxonomy.js";
import { computeSubtopicSummary, STATUS } from "./stats.js";

const TIER_WEIGHT = { HIGH: 3, MED: 2, LOW: 1 };

function effectiveStatus(entry) {
  if (entry.status === STATUS.RED) return STATUS.RED;
  if (entry.status === STATUS.UNTESTED) return STATUS.UNTESTED;
  if (entry.flagged) return STATUS.ORANGE; // guessed-correct still a review target
  return entry.status;
}

const PRIORITY_RANK = {
  [STATUS.RED]: 0,
  [STATUS.UNTESTED]: 1,
  [STATUS.ORANGE]: 2,
  [STATUS.GREEN]: 3,
};

function weightedPick(items, weightFn, rng = Math.random) {
  const weights = items.map(weightFn);
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return items[Math.floor(rng() * items.length)];
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function shuffle(arr, rng = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * @param {object} opts
 * @param {Array} opts.questionBank - all loaded question objects
 * @param {Array} opts.attempts - all past attempt records
 * @param {'mixed'|'subject'} opts.mode
 * @param {string} [opts.subjectFilter] - required when mode === 'subject'
 * @param {number} opts.setSize
 * @returns {Array} the assembled question set, shuffled
 */
export function buildSet({ questionBank, attempts, mode, subjectFilter, setSize }) {
  const pool =
    mode === "subject"
      ? questionBank.filter((q) => q.subject === subjectFilter)
      : questionBank;

  const subtopicsInScope =
    mode === "subject"
      ? allSubtopics().filter((s) => s.subject === subjectFilter)
      : allSubtopics();

  const summary = computeSubtopicSummary(attempts, subtopicsInScope);

  // Recent-exposure count per question id, to avoid always drawing the same
  // question for a subtopic once attempts accumulate.
  const seenCount = new Map();
  for (const a of attempts) {
    seenCount.set(a.questionId, (seenCount.get(a.questionId) || 0) + 1);
  }

  // Bucket candidate questions by subtopic key.
  const bySubtopic = new Map();
  for (const q of pool) {
    const key = `${q.subject}::${q.subtopic}`;
    if (!bySubtopic.has(key)) bySubtopic.set(key, []);
    bySubtopic.get(key).push(q);
  }

  // Order subtopics by priority rank, then tier weight (desc), with jitter.
  const subtopicOrder = [...summary.values()]
    .filter((e) => bySubtopic.has(`${e.subject}::${e.subtopic}`))
    .map((e) => ({ entry: e, key: `${e.subject}::${e.subtopic}`, rank: PRIORITY_RANK[effectiveStatus(e)] }))
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      const tw = TIER_WEIGHT[b.entry.tier] - TIER_WEIGHT[a.entry.tier];
      if (tw !== 0) return tw;
      return Math.random() - 0.5;
    });

  const maxPerSubtopic =
    mode === "subject" ? Math.max(2, Math.ceil(setSize / Math.max(1, subtopicsInScope.length))) : 2;

  const minSubjectsRequired = mode === "mixed" ? Math.min(5, setSize, SUBJECT_COUNT()) : 1;
  const minUntestedInSet = mode === "mixed" ? Math.min(3, setSize) : 0;

  function SUBJECT_COUNT() {
    return Object.keys(SUBJECTS).length;
  }

  const chosen = [];
  const perSubtopicCount = new Map();
  const subjectsUsed = new Set();
  let untestedIncluded = 0;

  function tryTake(subtopicEntry, { forceUntested = false } = {}) {
    if (chosen.length >= setSize) return false;
    const key = subtopicEntry.key;
    const count = perSubtopicCount.get(key) || 0;
    if (count >= maxPerSubtopic) return false;
    if (forceUntested && subtopicEntry.entry.status !== STATUS.UNTESTED) return false;

    const candidates = (bySubtopic.get(key) || []).filter((q) => !chosen.includes(q));
    if (candidates.length === 0) return false;

    const picked = weightedPick(candidates, (q) => 1 / (1 + (seenCount.get(q.id) || 0)));
    chosen.push(picked);
    perSubtopicCount.set(key, count + 1);
    subjectsUsed.add(picked.subject);
    if (subtopicEntry.entry.status === STATUS.UNTESTED) untestedIncluded += 1;
    return true;
  }

  // Pass 1: coverage guarantee — seed with untested subtopics first.
  if (minUntestedInSet > 0) {
    for (const s of subtopicOrder) {
      if (untestedIncluded >= minUntestedInSet) break;
      tryTake(s, { forceUntested: true });
    }
  }

  // Pass 2: fill by priority order, respecting caps, until setSize or subjects
  // exhausted. Loop repeatedly since each subtopic may yield a 2nd pick later.
  let progressed = true;
  while (chosen.length < setSize && progressed) {
    progressed = false;
    for (const s of subtopicOrder) {
      if (chosen.length >= setSize) break;
      if (tryTake(s)) progressed = true;
    }
  }

  // Pass 3: subject-variety top-up for mixed mode — if fewer than the
  // required distinct subjects are represented, try swapping in a question
  // from an unused subject for the weakest-priority chosen question.
  if (mode === "mixed" && subjectsUsed.size < minSubjectsRequired) {
    const unusedSubjects = Object.keys(SUBJECTS).filter((s) => !subjectsUsed.has(s));
    for (const subj of unusedSubjects) {
      if (subjectsUsed.size >= minSubjectsRequired) break;
      const subjSubtopics = subtopicOrder.filter((s) => s.entry.subject === subj);
      for (const s of subjSubtopics) {
        const candidates = (bySubtopic.get(s.key) || []).filter((q) => !chosen.includes(q));
        if (candidates.length === 0) continue;
        // Replace the lowest-priority (last) chosen question that isn't from
        // a subject we'd end up removing entirely.
        const removable = [...chosen].reverse().find((q) => {
          const countForSubject = chosen.filter((c) => c.subject === q.subject).length;
          return countForSubject > (q.subject === subj ? 0 : 1) || chosen.filter((c) => c.subject === q.subject).length > 1;
        });
        if (!removable) continue;
        const idx = chosen.indexOf(removable);
        chosen.splice(idx, 1, candidates[0]);
        subjectsUsed.add(subj);
        break;
      }
    }
  }

  // Pass 4: letter-balance nudge — if one letter dominates, try swapping one
  // instance for an alternate-answer question from the same subtopic.
  const maxLetterCount = Math.ceil(setSize * 0.4);
  for (let pass = 0; pass < 3; pass++) {
    const counts = { A: 0, B: 0, C: 0, D: 0 };
    for (const q of chosen) counts[q.correct] += 1;
    const dominant = Object.entries(counts).find(([, c]) => c > maxLetterCount);
    if (!dominant) break;
    const [letter] = dominant;
    const swapIdx = chosen.findIndex((q) => q.correct === letter);
    if (swapIdx === -1) break;
    const q = chosen[swapIdx];
    const key = `${q.subject}::${q.subtopic}`;
    const alt = (bySubtopic.get(key) || []).find(
      (c) => c.correct !== letter && !chosen.includes(c)
    );
    if (alt) chosen[swapIdx] = alt;
    else break;
  }

  return shuffle(chosen.slice(0, setSize));
}
