import { SUBJECTS, SUBJECT_NAMES, allSubtopics } from "./taxonomy.js";
import * as db from "./db.js";
import {
  computeSubtopicSummary,
  weakestSubtopics,
  strongestSubtopics,
  overconfidentMisses,
  subjectBreakdown,
  overallScore,
  STATUS,
  THRESHOLDS,
} from "./stats.js";
import { buildSet } from "./selector.js";

const EXAM_DATE = new Date("2027-02-23T00:00:00");
const RECAP_INTERVAL = 20;

// ---------------------------------------------------------------- state ---

let questionBank = [];
let attempts = [];

let session = null; // { id, mode, subjectFilter, setSize, timed, questions, index, correctCount, sinceRecap, recapBuffer }
let pendingChoice = null;
let lastGradedQuestion = null; // {question, choice, correct, confidence, guessed}

// ------------------------------------------------------------- helpers ---

function $(sel) {
  return document.querySelector(sel);
}
function el(tag, opts = {}, children = []) {
  const e = document.createElement(tag);
  if (opts.class) e.className = opts.class;
  if (opts.text != null) e.textContent = opts.text;
  if (opts.html != null) e.innerHTML = opts.html;
  for (const [k, v] of Object.entries(opts.attrs || {})) e.setAttribute(k, v);
  for (const c of children) e.appendChild(c);
  return e;
}

function showScreen(name) {
  document.querySelectorAll(".screen").forEach((s) => {
    s.hidden = s.dataset.screen !== name;
  });
}

function daysUntilExam() {
  const now = new Date();
  const ms = EXAM_DATE - now;
  return Math.ceil(ms / (1000 * 60 * 60 * 24));
}

function calibrationNote(correct, confidence, guessed) {
  if (guessed) return correct ? "correct guess — don't trust this yet" : "guessed and missed — expected";
  if (correct && confidence >= 8) return "well calibrated";
  if (correct && confidence <= 4) return "correct but low confidence — dig into why it worked";
  if (!correct && confidence >= 7) return "overconfident miss — high-value to review";
  if (!correct && confidence <= 4) return "appropriately uncertain";
  return "moderately calibrated";
}

function statusDotClass(status) {
  return { red: "dot-red", orange: "dot-orange", green: "dot-green", untested: "dot-untested" }[status];
}

// --------------------------------------------------------- data loading ---

async function loadQuestionBank() {
  const files = Object.values(SUBJECTS).map((s) => s.file);
  const results = await Promise.all(
    files.map((f) =>
      fetch(`data/questions/${f}`)
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => [])
    )
  );
  return results.flat();
}

async function refreshAttempts() {
  attempts = await db.getAllAttempts();
}

// ------------------------------------------------------------ home screen ---

function renderCountdown() {
  $("#countdown").textContent = `${daysUntilExam()} days out`;
}

function renderSubjectPicker() {
  const sel = $("#subject-picker");
  sel.innerHTML = "";
  for (const name of SUBJECT_NAMES) {
    sel.appendChild(el("option", { text: name, attrs: { value: name } }));
  }
}

function renderStatusMini() {
  const summary = computeSubtopicSummary(attempts, allSubtopics());
  const weak = weakestSubtopics(summary, 6);
  const container = $("#status-mini");
  container.innerHTML = "";

  if (weak.length === 0) {
    const text =
      attempts.length === 0
        ? "No attempts logged yet — status fills in as you drill."
        : `${attempts.length} attempt${attempts.length === 1 ? "" : "s"} logged — subtopic status appears once a topic has at least ${THRESHOLDS.MIN_ATTEMPTS_FOR_STATUS} attempts.`;
    container.appendChild(
      el("p", {
        text,
        attrs: { style: "color: var(--text-dim); font-size: 14px; margin: 0;" },
      })
    );
    return;
  }

  for (const w of weak) {
    const row = el("div", { class: "status-row" }, [
      el("div", { class: `status-dot ${statusDotClass(w.status)}` }),
      el("div", { class: "status-subtopic", text: `${w.subtopic}` }),
      el("div", { class: "status-acc", text: `${Math.round(w.accuracy * 100)}% (${w.attemptCount})` }),
    ]);
    container.appendChild(row);
  }
}

function currentHomeConfig() {
  const mode = $("#mode-picker .seg-btn.active").dataset.mode;
  const size = Number($("#size-picker .seg-btn.active").dataset.size);
  const timed = $("#timed-toggle").checked;
  const subjectFilter = $("#subject-picker").value;
  return { mode, size, timed, subjectFilter };
}

function wireHomeControls() {
  $("#mode-picker").addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    $("#mode-picker .seg-btn.active").classList.remove("active");
    btn.classList.add("active");
    $("#subject-picker-row").hidden = btn.dataset.mode !== "subject";
  });

  $("#size-picker").addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    $("#size-picker .seg-btn.active").classList.remove("active");
    btn.classList.add("active");
  });

  $("#start-btn").addEventListener("click", startSession);
  $("#view-stats-btn").addEventListener("click", () => {
    renderStats();
    showScreen("stats");
  });
  $("#stats-back-btn").addEventListener("click", () => showScreen("home"));

  $("#export-btn").addEventListener("click", async () => {
    const data = await db.exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mbe-drill-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  $("#import-input").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      await db.importAll(JSON.parse(text));
      await refreshAttempts();
      renderStatusMini();
      alert("Progress imported.");
    } catch (err) {
      alert(`Import failed: ${err.message}`);
    } finally {
      e.target.value = "";
    }
  });
}

// --------------------------------------------------------- session flow ---

function startSession() {
  const { mode, size, timed, subjectFilter } = currentHomeConfig();

  const questions = buildSet({
    questionBank,
    attempts,
    mode,
    subjectFilter: mode === "subject" ? subjectFilter : undefined,
    setSize: size,
  });

  if (questions.length === 0) {
    alert("No questions available for that selection yet.");
    return;
  }

  session = {
    id: db.genId(),
    mode,
    subjectFilter: mode === "subject" ? subjectFilter : null,
    setSize: questions.length,
    timed,
    startedAt: Date.now(),
    questions,
    index: 0,
    correctCount: 0,
    sinceRecap: 0,
    recapBuffer: [],
  };

  db.addSession({
    id: session.id,
    startedAt: session.startedAt,
    mode: session.mode,
    subjectFilter: session.subjectFilter,
    setSize: session.setSize,
    timed: session.timed,
    runningScore: "0/0",
  });

  showScreen("question");
  renderQuestion();
}

function currentQuestion() {
  return session.questions[session.index];
}

function renderQuestion() {
  pendingChoice = null;
  const q = currentQuestion();

  $("#q-progress").textContent = `Q${session.index + 1} / ${session.questions.length}`;
  $("#q-score").textContent = `${session.correctCount}/${session.index}`;

  $("#q-stem").textContent = q.stem;
  $("#q-call").textContent = q.call;

  const choicesEl = $("#q-choices");
  choicesEl.innerHTML = "";
  for (const letter of ["A", "B", "C", "D"]) {
    const btn = el(
      "button",
      { class: "choice-btn", attrs: { type: "button", "data-letter": letter } },
      [el("span", { class: "choice-letter", text: letter }), el("span", { text: q.choices[letter] })]
    );
    btn.addEventListener("click", () => selectChoice(letter));
    choicesEl.appendChild(btn);
  }

  $("#confidence-slider").value = 5;
  $("#confidence-value").textContent = "5";
  $("#guess-check").checked = false;
  $("#submit-btn").disabled = true;
}

function selectChoice(letter) {
  pendingChoice = letter;
  document.querySelectorAll("#q-choices .choice-btn").forEach((b) => {
    b.classList.toggle("selected", b.dataset.letter === letter);
  });
  $("#submit-btn").disabled = false;
}

function wireQuestionControls() {
  $("#confidence-slider").addEventListener("input", (e) => {
    $("#confidence-value").textContent = e.target.value;
  });
  $("#submit-btn").addEventListener("click", submitAnswer);
  $("#quit-btn").addEventListener("click", () => {
    if (confirm("Quit this session? Answered questions are already saved.")) {
      session = null;
      showScreen("home");
      renderStatusMini();
    }
  });
}

async function submitAnswer() {
  if (!pendingChoice) return;
  const q = currentQuestion();
  const confidence = Number($("#confidence-slider").value);
  const guessed = $("#guess-check").checked;
  const correct = pendingChoice === q.correct;

  const attempt = {
    id: db.genId(),
    timestamp: Date.now(),
    subject: q.subject,
    subtopic: q.subtopic,
    questionId: q.id,
    result: correct ? "Y" : "N",
    confidence,
    guessed,
    sessionId: session.id,
  };
  await db.addAttempt(attempt);
  attempts.push(attempt);

  if (correct) session.correctCount += 1;
  session.index += 1;
  session.sinceRecap += 1;

  if (!correct || confidence <= 4 || guessed) {
    session.recapBuffer.push({ question: q, choice: pendingChoice, correct, confidence, guessed });
  }

  lastGradedQuestion = { question: q, choice: pendingChoice, correct, confidence, guessed };

  await db.updateSession({
    id: session.id,
    startedAt: session.startedAt,
    mode: session.mode,
    subjectFilter: session.subjectFilter,
    setSize: session.setSize,
    timed: session.timed,
    runningScore: `${session.correctCount}/${session.index}`,
  });

  renderGrading();
  showScreen("grading");
}

// ------------------------------------------------------------- grading ---

function renderGrading() {
  const { question: q, choice, correct, confidence, guessed } = lastGradedQuestion;

  $("#g-progress").textContent = `Q${session.index} / ${session.questions.length}`;
  $("#g-score").textContent = `${session.correctCount}/${session.index}`;

  const card = $("#grading-card");
  card.innerHTML = "";

  const header = el("div", { class: "grade-header" }, [
    el("span", { text: `Your answer: ${choice}` }),
    el("span", { class: correct ? "mark-correct" : "mark-incorrect", text: correct ? "✅" : "✗" }),
  ]);
  card.appendChild(header);

  card.appendChild(
    el("div", {
      class: "calibration-note",
      text: `Confidence: ${confidence}/10${guessed ? " (flagged as guess)" : ""} — ${calibrationNote(
        correct,
        confidence,
        guessed
      )}`,
    })
  );

  card.appendChild(el("div", { class: "subject-tag", text: `${q.subject} — ${q.subtopic}` }));

  card.appendChild(el("div", { class: "correct-answer-line", text: `Correct answer: ${q.correct}` }));
  card.appendChild(el("p", { class: "rule-explanation", text: q.explanations[q.correct] }));

  card.appendChild(
    el("blockquote", { class: "stem-quote", text: `${q.stem} ${q.call}` })
  );

  for (const letter of ["A", "B", "C", "D"]) {
    const isCorrect = letter === q.correct;
    const block = el("div", { class: `choice-explain ${isCorrect ? "is-correct" : ""}` }, [
      el("div", { class: "choice-text", text: `${letter}: ${q.choices[letter]}` }),
      el("div", { class: "choice-why", text: q.explanations[letter] }),
    ]);
    card.appendChild(block);
  }

  card.appendChild(
    el("div", { class: "trap-block" }, [
      el("div", { class: "trap-title", text: "Trap to internalize" }),
      el("div", { class: "trap-text", text: q.trap }),
    ])
  );

  const pct = session.index ? Math.round((session.correctCount / session.index) * 100) : 0;
  card.appendChild(
    el("div", {
      class: "running-score-line",
      text: `Running Score: ${session.correctCount}/${session.index} (${pct}%)`,
    })
  );
}

function wireGradingControls() {
  $("#next-btn").addEventListener("click", advanceAfterGrading);
}

function advanceAfterGrading() {
  const done = session.index >= session.questions.length;
  const recapDue = session.sinceRecap >= RECAP_INTERVAL && session.recapBuffer.length > 0;

  if (recapDue) {
    renderRecap();
    showScreen("recap");
    return;
  }
  if (done) {
    renderComplete();
    showScreen("complete");
    return;
  }
  renderQuestion();
  showScreen("question");
}

// --------------------------------------------------------------- recap ---

function renderRecap() {
  const card = $("#recap-card");
  card.innerHTML = "";
  card.appendChild(
    el("p", {
      text: `Recap — ${session.recapBuffer.length} question(s) to review from this block.`,
      attrs: { style: "color: var(--text-dim); font-size: 14px; margin-top: 0;" },
    })
  );
  for (const item of session.recapBuffer) {
    const div = el("div", { class: "recap-item" }, [
      el("div", { class: "recap-subtopic", text: `${item.question.subject} — ${item.question.subtopic}` }),
      el("div", {
        class: "recap-note",
        text: `${item.correct ? "Low-confidence correct" : "Missed"}: ${item.question.explanations[item.question.correct]}`,
      }),
      el("div", { class: "recap-note", text: `Trap: ${item.question.trap}` }),
    ]);
    card.appendChild(div);
  }
}

function wireRecapControls() {
  $("#recap-continue-btn").addEventListener("click", () => {
    session.sinceRecap = 0;
    session.recapBuffer = [];
    const done = session.index >= session.questions.length;
    if (done) {
      renderComplete();
      showScreen("complete");
    } else {
      renderQuestion();
      showScreen("question");
    }
  });
}

// ------------------------------------------------------------ complete ---

function renderComplete() {
  const card = $("#complete-card");
  card.innerHTML = "";
  const pct = session.index ? Math.round((session.correctCount / session.index) * 100) : 0;

  card.appendChild(
    el("div", { class: "complete-stat" }, [
      el("span", { text: "Score" }),
      el("span", { text: `${session.correctCount}/${session.index} (${pct}%)` }),
    ])
  );

  const sessionAttempts = attempts.filter((a) => a.sessionId === session.id);
  const bySubject = subjectBreakdown(sessionAttempts);
  for (const s of bySubject) {
    card.appendChild(
      el("div", { class: "complete-stat" }, [
        el("span", { text: s.subject }),
        el("span", { text: `${s.correct}/${s.attempts} (${Math.round(s.accuracy * 100)}%)` }),
      ])
    );
  }
}

function wireCompleteControls() {
  $("#complete-home-btn").addEventListener("click", () => {
    session = null;
    renderCountdown();
    renderStatusMini();
    showScreen("home");
  });
}

// --------------------------------------------------------------- stats ---

function renderStats() {
  const container = $("#stats-content");
  container.innerHTML = "";

  const overall = overallScore(attempts);
  container.appendChild(el("div", { class: "stats-section-title", text: "Overall" }));
  container.appendChild(
    el("div", { class: "card" }, [
      el("div", { class: "complete-stat" }, [
        el("span", { text: "Total answered" }),
        el("span", { text: `${overall.total}` }),
      ]),
      el("div", { class: "complete-stat" }, [
        el("span", { text: "Accuracy" }),
        el("span", { text: overall.accuracy != null ? `${Math.round(overall.accuracy * 100)}%` : "—" }),
      ]),
    ])
  );

  const summary = computeSubtopicSummary(attempts, allSubtopics());

  container.appendChild(el("div", { class: "stats-section-title", text: "Weakest subtopics" }));
  const weakCard = el("div", { class: "card" });
  const weak = weakestSubtopics(summary, 5);
  if (weak.length === 0) {
    weakCard.appendChild(el("p", { text: "Not enough data yet.", attrs: { style: "margin:0;color:var(--text-dim);" } }));
  }
  for (const w of weak) {
    weakCard.appendChild(
      el("div", { class: "status-row" }, [
        el("div", { class: `status-dot ${statusDotClass(w.status)}` }),
        el("div", { class: "status-subtopic", text: `${w.subject} — ${w.subtopic}` }),
        el("div", { class: "status-acc", text: `${Math.round(w.accuracy * 100)}% (${w.attemptCount})` }),
      ])
    );
  }
  container.appendChild(weakCard);

  container.appendChild(el("div", { class: "stats-section-title", text: "Strongest subtopics" }));
  const strongCard = el("div", { class: "card" });
  const strong = strongestSubtopics(summary, 5);
  if (strong.length === 0) {
    strongCard.appendChild(el("p", { text: "Not enough data yet.", attrs: { style: "margin:0;color:var(--text-dim);" } }));
  }
  for (const s of strong) {
    strongCard.appendChild(
      el("div", { class: "status-row" }, [
        el("div", { class: `status-dot ${statusDotClass(s.status)}` }),
        el("div", { class: "status-subtopic", text: `${s.subject} — ${s.subtopic}` }),
        el("div", { class: "status-acc", text: `${Math.round(s.accuracy * 100)}% (${s.attemptCount})` }),
      ])
    );
  }
  container.appendChild(strongCard);

  container.appendChild(el("div", { class: "stats-section-title", text: "Overconfident misses" }));
  const overCard = el("div", { class: "card" });
  const misses = overconfidentMisses(attempts).slice(-8).reverse();
  if (misses.length === 0) {
    overCard.appendChild(el("p", { text: "None yet — good sign.", attrs: { style: "margin:0;color:var(--text-dim);" } }));
  }
  for (const m of misses) {
    overCard.appendChild(
      el("div", { class: "status-row" }, [
        el("div", { class: "status-subtopic", text: `${m.subject} — ${m.subtopic}` }),
        el("div", { class: "status-acc", text: `conf ${m.confidence}/10` }),
      ])
    );
  }
  container.appendChild(overCard);

  container.appendChild(el("div", { class: "stats-section-title", text: "By subject" }));
  const subjCard = el("div", { class: "card" });
  const breakdown = subjectBreakdown(attempts);
  if (breakdown.length === 0) {
    subjCard.appendChild(el("p", { text: "No attempts yet.", attrs: { style: "margin:0;color:var(--text-dim);" } }));
  }
  for (const b of breakdown) {
    subjCard.appendChild(
      el("div", { class: "complete-stat" }, [
        el("span", { text: b.subject }),
        el("span", { text: `${b.correct}/${b.attempts} (${Math.round(b.accuracy * 100)}%)` }),
      ])
    );
  }
  container.appendChild(subjCard);
}

// ---------------------------------------------------------------- init ---

async function init() {
  renderCountdown();
  renderSubjectPicker();
  wireHomeControls();
  wireQuestionControls();
  wireGradingControls();
  wireRecapControls();
  wireCompleteControls();

  [questionBank] = await Promise.all([loadQuestionBank(), refreshAttempts()]);
  renderStatusMini();

  showScreen("home");
}

init();
