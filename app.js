"use strict";
const paths = {
  globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  book:'<path d="M12 5.8C9.4 4 5.7 3.7 2.8 4.6v14c3-.9 6.5-.6 9.2 1.1 2.7-1.7 6.2-2 9.2-1.1v-14c-2.9-.9-6.6-.6-9.2 1.2Zm0 0v13.6"/>',
  clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
  save:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4m-4-11 2.5 2.5L16 8"/>',
  cards:'<rect x="3.5" y="7" width="14" height="13" rx="2"/><path d="M8 4h10.5A2.5 2.5 0 0 1 21 6.5V15"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  ports:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 8v4m3-4v4m4-4v4m3-4v4m-9 4h8"/>',
  network:'<rect x="9" y="2.8" width="6" height="5" rx="1"/><rect x="2" y="16" width="6" height="5" rx="1"/><rect x="16" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M5 16v-4h14v4"/>',
  wifi:'<path d="M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0m-11 4a6 6 0 0 1 8 0"/><circle cx="12" cy="20" r="1" fill="currentColor"/>',
  swap:'<path d="M3 8h16m-4-4 4 4-4 4M21 16H5m4 4-4-4 4-4"/>',
  shield:'<path d="m12 2.5 8 3.2v5.7c0 4.9-3.5 8-8 10.1-4.5-2.1-8-5.2-8-10.1V5.7l8-3.2Z"/><path d="m8.3 11.8 2.4 2.5 5-5.1"/>',
  terminal:'<rect x="2.5" y="4" width="19" height="16" rx="2"/><path d="m6.5 9 3 3-3 3m6 0h4"/>',
  chart:'<path d="M4 20h16M6 16v-4m6 4V5m6 11V9"/>',
  x:'<path d="m6 6 12 12M18 6 6 18"/>',
  cross:'<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/>',
  tick:'<path d="m5 12 4.5 4.5L19 7"/>',
  correct:'<circle cx="12" cy="12" r="9"/><path d="m8 12 2.7 2.8 5.4-6"/>',
  keys:'<rect x="1.5" y="5.5" width="21" height="13" rx="2"/><path d="M5 9h.4M9 9h.4m3.6 0h.4m3.6 0h.4M5 12h.4M9 12h.4m3.6 0h.4m3.6 0h.4M8 15h8"/>',
  pause:'<path d="M8 5v14m8-14v14"/>',
  play:'<path d="m7 4 12 8-12 8Z"/>',
  restart:'<path d="M3 11a9 9 0 1 1 2.7 7M3 4v7h7"/>',
};

function icon(name) {
  return '<svg class="ic" aria-hidden="true" viewBox="0 0 24 24">' + paths[name] + '</svg>';
}
function escapeText(value) {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[c]));
}
function labText(value) {
  const tokens = /\b(?:\d{1,3}\.){3}\d{1,3}(?:\/\d{1,2}|:\d+)?\b|\b(?:TCP|UDP|[Pp]ort) (?:port )?\d+\b|\b\d+(?= on the server\b)/g;
  return escapeText(value).replace(tokens, token => '<code>' + token + '</code>');
}

function terminalOutput(sample) {
  return '<figure class="terminal"><figcaption>' + icon("terminal") + t("output") + '</figcaption>' +
    '<pre><code>' + escapeText(sample) + '</code></pre></figure>';
}

const $ = id => document.getElementById(id);
document.querySelectorAll("[data-icon]").forEach(el => el.innerHTML = icon(el.dataset.icon));
const quiz = $("quiz");
const guide = $("guide");
let storageAvailable = true;

function readSaved() {
  try {
    const data = JSON.parse(localStorage.getItem(SAVE_KEY));
    return validRun(data) ? data : null;
  } catch {
    return null;
  }
}
function storageFailed() {
  storageAvailable = false;
  const label = $("save-status").querySelector("[data-text]");
  label.dataset.text = "unsaved";
  label.textContent = t("unsaved");
}
function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(run));
  } catch {
    storageFailed();
  }
}
let run = readSaved() || newRun();
save();
let timer;
let shownIndex = run.history.length;
const topicTotals = TOPICS.map((_, index) => QUESTIONS.filter(q => q.topic === index).length);

function renderSidebar() {
  const {completed, correct, missed} = summarize(run);
  const active = currentQuestion(run)?.topic;
  $("topics").innerHTML = TOPICS.map((topic, i) => {
    const done = active === undefined || i < active;
    const current = i === active;
    const number = topicTotals[i];
    return '<li class="track ' + (current ? 'active' : done ? 'done' : '') + '"' +
      (current ? ' aria-current="step"' : '') + '><span class="track-icon">' + icon(done ? 'correct' : topic.icon) +
      '</span><span class="track-title">' + topic.name[language] + '</span><span class="track-count" aria-label="' + t("questions", {n: number}) + '">' +
      t("countShort", {n: number}) + '</span></li>';
  }).join("");
  $("stats").innerHTML = [[correct, "correct", "good", "correct"], [missed, "incorrect", "bad", "cross"],
    [completed ? Math.round(correct / completed * 100) + "%" : "—", "accuracy", "", "chart"]].map(([value, label, cls, symbol]) =>
    '<div class="stat ' + cls + '"><span class="stat-value">' + value + '</span><span class="stat-label">' +
    icon(symbol) + t(label) + '</span></div>').join("");
}

function answerMarkup(q, value) {
  return q.type === "command" ? '<code class="command-text">' + escapeText(value) + '</code>' : labText(q.options.find(option => option.id === value)[language]);
}

function reviewEntry(q, tries, index) {
  const heading = q.type === "command" ? t("yourCommands") : t("yourChoices");
  const answerLabel = q.type === "command" ? t("expected") : t("rightAnswer");
  return '<details id="review-' + q.id + '"><summary><code>' + t("question") + ' ' + (index + 1) + '</code> · ' + labText(q.prompt[language]) + '</summary>' +
    (q.sample ? terminalOutput(q.sample) : '') +
    '<p><strong>' + heading + '</strong></p><ol>' +
    tries.map(value => '<li>' + answerMarkup(q, value) + '</li>').join("") + '</ol>' +
    '<p class="answer"><strong>' + answerLabel + '</strong> · ' + answerMarkup(q, q.answer) + '</p><p>' +
    labText(q.explanation[language]) + '</p></details>';
}

function renderResults() {
  const {correct, missed} = summarize(run);
  const misses = [], commands = [];
  run.history.forEach((tries, index) => {
    const q = questionAt(run, index);
    if (!answeredCorrectly(tries, q)) misses.push(reviewEntry(q, tries, index));
    else if (q.type === "command") commands.push(reviewEntry(q, tries, index));
  });
  quiz.innerHTML = '<div class="eyebrow">' + icon("correct") + t("complete") + '</div><h2 id="prompt" tabindex="-1" class="results-title">' + t("results") + '</h2>' +
    '<p class="scoreline"><span class="sr">' + t("score") + ' </span><strong>' + correct + ' / ' + QUESTIONS.length + '</strong> &nbsp; ' + Math.round(correct / QUESTIONS.length * 100) +
    '%</p><p>' + t("scoreCounts", {correct, missed}) + '</p><div class="actions"><button class="submit" id="restart">' +
    icon("restart") + t("restart") + '</button></div><section class="review"><h3>' + t("missed") + '</h3>' +
    (missed ? misses.join("") : '<p>' + t("perfect") + '</p>') + '</section>' +
    (commands.length ? '<section class="review"><h3>' + t("correctCommands") + '</h3>' + commands.join("") + '</section>' : '');
}

function optionRow(q, choice, resolved) {
  const tried = run.tries.includes(choice);
  const wrong = tried && choice !== q.answer;
  const right = resolved && choice === q.answer;
  const status = right ? "right" : wrong ? "wrong" : "";
  return '<label class="option ' + status + '"><input name="choice" type="radio" value="' + choice + '"' +
    (tried || resolved ? ' disabled' : '') + (run.selected === choice ? ' checked' : '') + '>' +
    '<span class="key" aria-hidden="true">' + "ABCD"[choice] + '</span><span class="opttext">' +
    answerMarkup(q, choice) + '</span>' +
    (right || wrong ? '<span class="sr"> — ' + t(right ? "rightAnswer" : "tried") + '</span>' : '') +
    '<span class="marker" aria-hidden="true">' + (right ? icon("correct") : wrong ? icon("cross") : "") + '</span></label>';
}

function feedback(q, resolved) {
  if (!run.tries.length) return "";
  const correct = answeredCorrectly(run.tries, q);
  const title = t(correct ? "correctFeedback" : resolved ? "incorrectFeedback" : "again");
  return '<div class="feedback ' + (correct ? 'good' : '') + '" role="status"><div class="feedback-title">' +
    icon(correct ? "correct" : "cross") + title + '</div>' +
    (resolved && q.type === "command" ? '<p><strong>' + t("expected") + '</strong> · ' + answerMarkup(q, q.answer) + '</p>' :
      resolved && !correct ? '<p><strong>' + t("rightAnswer") + '</strong> · ' + answerMarkup(q, q.answer) + '</p>' : '') +
    (resolved ? '<p>' + labText(q.explanation[language]) + '</p>' : '') + '</div>';
}

// Draft writes are synchronous so an immediate refresh keeps the last keystroke.
// Scope each draft to one attempt, independent of the locked scoring record.
function draftKey() {
  return [SAVE_KEY, "draft", run.id, run.history.length, run.tries.length].join(".");
}

let draft;
function commandDraft() {
  const key = draftKey();
  if (storageAvailable) {
    try {
      const text = localStorage.getItem(key);
      if (text !== null) return text;
    } catch { storageFailed(); }
  }
  return draft?.key === key ? draft.text : run.tries.at(-1) || "";
}

function answerControls(q, resolved) {
  if (q.type !== "command") {
    return '<fieldset class="choices" aria-labelledby="prompt">' +
      q.options.map(option => optionRow(q, option.id, resolved)).join("") + '</fieldset>';
  }
  const value = resolved ? run.tries.at(-1) : commandDraft();
  return '<label class="command-label" for="command">' + t("typeCommand") + '</label>' +
    '<input id="command" class="command-input" type="text" autocomplete="off" autocapitalize="off" ' +
    'autocorrect="off" spellcheck="false" aria-describedby="prompt" value="' + escapeText(value) + '"' +
    (resolved ? ' readonly' : '') + '>';
}

function renderQuestion() {
  const q = currentQuestion(run);
  const index = run.history.length;
  const resolved = finished(run.tries, q);
  const left = 3 - run.tries.length;
  const topic = TOPICS[q.topic];
  const count = index + 1;
  const ticks = Array.from({length:3}, (_, i) => '<b class="' + (i >= left ? 'used' : '') + '"></b>').join("");
  quiz.innerHTML = '<div class="section-meta"><span class="question-number">' + icon("terminal") + t("question") + ' ' + (language === "en" ? String(count).padStart(2, "0") : count) + ' <span class="total">/ 50</span></span>' +
    '<span class="attempts"><span class="ticks" aria-hidden="true">' + ticks + '</span>' +
    t(left === 1 ? "attempt" : "attempts", {n: left}) + '</span></div>' +
    '<div class="progress" role="progressbar" aria-label="' + t("position") + '" aria-valuenow="' + count +
    '" aria-valuemin="0" aria-valuemax="50" aria-valuetext="' + t("positionText", {n: count}) + '"><span style="width:' + count * 2 + '%"></span></div>' +
    '<div class="question-tags"><span class="topic-tag">' + icon(topic.icon) + topic.name[language] + '</span>' +
    '<span class="difficulty-tag">' + t(q.difficulty) + '</span></div>' +
    '<h2 class="q-title" id="prompt" tabindex="-1">' + labText(q.prompt[language]) + '</h2>' +
    (q.sample ? terminalOutput(q.sample) : '') +
    '<form id="answer-form">' + answerControls(q, resolved) + feedback(q, resolved) +
    '<div id="hint" role="status"></div><div class="actions">' +
    (resolved ? '<span class="advance-note">' + t(run.nextAt === null ? "paused" : index === 49 ? "opening" : "next") +
      '</span><button type="button" class="quiet" id="pause">' + icon(run.nextAt === null ? "play" : "pause") +
      t(run.nextAt === null ? "continue" : "pause") + '</button>' :
      '<button type="submit" class="submit" id="check">' + icon("correct") +
      t("check") + '</button><span class="shortcuts">' + icon("keys") +
      (q.type === "command" ? "" : "<kbd>A–D</kbd> " + t("selectKey") + " · ") + '<kbd>Enter</kbd> ' + t("checkKey") + '</span>') +
    '</div></form>';
}

function render(focusChange = false) {
  clearTimeout(timer);
  const index = run.history.length;
  const entry = classroomReporting.enrollment(run.id);
  $("entry").hidden = !!entry?.joined;
  $("workspace").hidden = !entry?.joined;
  const skip = document.querySelector(".skip");
  skip.href = entry?.joined ? "#quiz" : "#student-name";
  showMessage(skip, entry?.joined ? "skip" : "skipEntry");
  if (entry?.joined) {
    try { classroomReporting.update(run,entry); } catch { showMessage($("report-status"),"outboxFailed"); }
  } else {
    classroomReporting.update(run,null);
    if (entry?.name && !$("student-name").value) $("student-name").value=entry.name;
    return;
  }
  if (index === QUESTIONS.length) renderResults();
  else renderQuestion();
  renderSidebar();
  if (index !== shownIndex || focusChange) {
    $("prompt").focus({preventScroll:true});
    if (quiz.getBoundingClientRect().top < -8) quiz.scrollIntoView({block:"start"});
  }
  shownIndex = index;
  if (run.nextAt !== null && !guide.open) {
    const expected = run.nextAt;
    timer = setTimeout(() => change(() => run.nextAt === expected && advance(run)), Math.max(0, expected - Date.now()));
  }
}

/* Serialize shared-browser edits and reject actions from an older question or run. */
function change(action, after) {
  const id = run.id, index = run.history.length, attempts = run.tries.length;
  function apply() {
    const latest = storageAvailable && readSaved();
    if (latest) run = latest;
    if (run.id !== id || run.history.length !== index || run.tries.length !== attempts) {
      render();
      return;
    }
    if (action() === false) return;
    save();
    render();
    after?.();
  }
  if (navigator.locks) return navigator.locks.request(SAVE_KEY, apply);
  apply();
}

function select(choice, focus) {
  if (!canSelect(run, choice)) return;
  change(() => {
    if (!canSelect(run, choice)) return false;
    run.selected = choice;
  }, () => { if (focus) quiz.querySelector('input[value="' + choice + '"]').focus({preventScroll:true}); });
}

quiz.addEventListener("change", e => {
  if (e.target.name === "choice") select(Number(e.target.value), true);
});
quiz.addEventListener("input", e => {
  if (e.target.id !== "command" || e.target.readOnly) return;
  draft = {key: draftKey(), text: e.target.value};
  try { localStorage.setItem(draft.key, draft.text); } catch { storageFailed(); }
  delete $("hint").dataset.text;
  $("hint").textContent = "";
});

function submit() {
  if (!currentQuestion(run) || finished(run.tries, currentQuestion(run))) return;
  const typed = $("command")?.value;
  const submittedDraftKey = typed === undefined ? null : draftKey();
  change(() => {
    const value = typed ?? run.selected;
    const message = submissionHint(run, value);
    if (message) {
      const hint = $("hint");
      hint.className = "hint";
      hint.dataset.text = message;
      hint.textContent = t(message);
      quiz.querySelector("input:enabled")?.focus({preventScroll:true});
      return false;
    }
    return checkAnswer(run, Date.now(), value);
  }, () => {
    if (submittedDraftKey) {
      try { localStorage.removeItem(submittedDraftKey); } catch { storageFailed(); }
    }
    const nextControl = $("pause") || quiz.querySelector("input:enabled");
    nextControl?.focus({preventScroll:true});
    if (nextControl && $("pause")) quiz.querySelector(".feedback").scrollIntoView({block:"nearest"});
  });
}
quiz.addEventListener("submit", e => {e.preventDefault();submit();});
quiz.addEventListener("keydown", e => {
  if (e.target.id === "command") {
    if (e.key === "Enter" && e.repeat) e.preventDefault();
    return; // Native form submission handles Enter. All text editing keys stay native.
  }
  if (e.repeat && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); return; }
  if (e.altKey || e.metaKey || e.ctrlKey || guide.open) return;
  if (e.target.matches("input") && e.key === "Enter") {e.preventDefault(); submit();return;}
  if (e.key.length === 1 && /^[a-d]$/i.test(e.key) && !e.repeat) {
    e.preventDefault();select("ABCD".indexOf(e.key.toUpperCase()), true);
  }
});
quiz.addEventListener("click", e => {
  if (e.detail > 1) return;
  if (e.target.closest("#pause")) change(() => {
    if (run.nextAt === null) return advance(run);
    run.nextAt = null;
  }, () => $("pause")?.focus({preventScroll:true}));
  if (e.target.closest("#restart")) change(() => {
    if (currentQuestion(run)) return false;
    run = newRun();
    $("student-name").value="";
  });
});
$("open-guide").addEventListener("click", () => {clearTimeout(timer);guide.showModal();});
$("close-guide").addEventListener("click", () => guide.close());
guide.addEventListener("close", () => {
  if (run.nextAt !== null) change(() => {run.nextAt = Date.now() + 9000;});
  else render();
});
$("entry-form").addEventListener("submit", async e => {
  e.preventDefault();
  const name=$("student-name").value.trim();
  if (!name) {showMessage($("entry-error"),"enterName");return;}
  const button=e.currentTarget.querySelector("button");
  button.disabled=true;
  showMessage($("entry-error"),"connecting");
  try {
    await classroomReporting.start(run,name);
    showMessage($("entry-error"),"");
    render(true);
  } catch (error) {showMessage($("entry-error"),errorKey(error));}
  finally {button.disabled=false;}
});

function translatePage() {
  localizeControls();
  document.querySelector(".topology img").src = "assets/topology.svg" + (language === "az" ? "#az" : "");
  // Only the two authored guide paragraphs contain inline emphasis.
  document.querySelectorAll("[data-rich]").forEach(el => { el.innerHTML = t(el.dataset.rich); });
  document.querySelectorAll("[data-alt]").forEach(el => { el.alt = t(el.dataset.alt); });
}

function switchLanguage(next) {
  if (next === language) return;
  const expanded = Array.from(quiz.querySelectorAll("details[open]"), detail => detail.id);
  const hintKey = $("hint")?.dataset.text;
  const command = $("command");
  const typed = command?.value;
  language = next;
  translatePage();
  render();
  if (command && $("command")) $("command").value = typed;
  if (hintKey && $("hint")) {
    $("hint").className = "hint";
    $("hint").dataset.text = hintKey;
    $("hint").textContent = t(hintKey);
  }
  expanded.forEach(id => { if ($(id)) $(id).open = true; });
}

$("language").addEventListener("change", e => {
  switchLanguage(e.target.value);
  try { localStorage.setItem(LANGUAGE_KEY, language); } catch { /* Keep this visit's preference. */ }
});
window.addEventListener("storage", e => {
  if (e.key === LANGUAGE_KEY) switchLanguage(e.newValue === "az" ? "az" : "en");
  if (e.key === "blues-lab.class.join."+run.id) render();
  if (e.key !== SAVE_KEY) return;
  const next = readSaved();
  if (next) {run = next;render();}
});
translatePage();
render();
