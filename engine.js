const SAVE_KEY = "blues-lab.quiz.v1";

function newRun() {
  const id = globalThis.crypto?.randomUUID?.() || (Date.now() + "-" + Math.random());
  return {version: 3, id, history: [], tries: [], selected: null, nextAt: null};
}

function questionAt(run, index) {
  if (run.version === undefined && LEGACY_SLOTS[index]) return LEGACY_SLOTS[index];
  if (run.version !== 3 && PREVIOUS_SLOTS[index]) return PREVIOUS_SLOTS[index];
  return QUESTIONS[index];
}

function currentQuestion(run) {
  return questionAt(run, run.history.length);
}

// Compare token strings only. Keep operands and flag case intact when folding aliases.
function commandKey(raw) {
  const text = raw.trim().replace(/^\$\s*/, "").replace(/^sudo(?:\s+|$)/, "").trim().replace(/\s+/g, " ");
  const [program, ...args] = text.split(" ");
  if (program === "ip") {
    return text
      .replace(/^ip -(?:br|brief) (?:a|addr|address)(?= |$)/, "ip -br addr")
      .replace(/^ip -br addr (?:show|sh|list)(?= |$)/, "ip -br addr")
      .replace(/^ip (?:l|li|link) (?:show|sh|list|lst)(?: dev)? (?=\S)/, "ip link show dev ")
      .replace(/^ip (?:n|neigh|neighbor|neighbour)(?= |$)/, "ip neigh")
      .replace(/^ip neigh (?:show|sh|list|lst)(?= |$)/, "ip neigh");
  }
  if (program === "tcpdump") {
    const flags = [];
    while (args.length && /^-[ne]+$/.test(args[0])) flags.push(args.shift().slice(1));
    return ["tcpdump", ...Array.from(new Set(flags.join(""))).sort().map(flag => "-" + flag), ...args].join(" ");
  }
  if (program === "ping") {
    return text.replace(/ -c(\d+)(?= |$)/g, " -c $1")
      .replace(/^ping (\S+) -c (\d+)$/, "ping -c $2 $1");
  }
  if (program === "traceroute") return text.replace(/^traceroute ([^- ]\S*) -n$/, "traceroute -n $1");
  if (program === "dig") {
    const server = args.find(arg => arg.startsWith("@"));
    const query = args.filter(arg => arg !== server);
    if (server && args.length === query.length + 1) {
      // DNS names and record types are case-insensitive. dig defaults to type A.
      const typeIndex = query.indexOf("-t");
      let type = "A";
      if (typeIndex >= 0) {
        if (!/^[a-zA-Z]+$/.test(query[typeIndex + 1] || "")) return text;
        type = query.splice(typeIndex, 2)[1];
      } else if (query.length === 2) {
        type = query.pop();
      }
      if (query.length === 1 && /^[a-zA-Z0-9.-]+$/.test(query[0]) && /^[a-zA-Z]+$/.test(type)) {
        return ["dig", server, query[0].toLowerCase().replace(/\.$/, ""), type.toUpperCase()].join(" ");
      }
    }
  }
  return text;
}

function answerKey(q, value) {
  return q.type === "command" ? commandKey(value) : value;
}

function answeredCorrectly(tries, q) {
  return tries.some(value => answerKey(q, value) === answerKey(q, q.answer));
}

function finished(tries, q) {
  return tries.length === 3 || answeredCorrectly(tries, q);
}

function validChoice(choice) {
  return Number.isInteger(choice) && choice >= 0 && choice < 4;
}

function validTries(tries, q) {
  if (!Array.isArray(tries) || tries.length > 3) return false;
  if (!tries.every(value => q.type === "command" ? typeof value === "string" && commandKey(value) !== "" : validChoice(value))) return false;
  const keys = tries.map(value => answerKey(q, value));
  return new Set(keys).size === keys.length && !answeredCorrectly(tries.slice(0, -1), q);
}

function validRun(run) {
  if (!run || ![undefined, 2, 3].includes(run.version) || typeof run.id !== "string"
      || !Array.isArray(run.history) || run.history.length > QUESTIONS.length || !Array.isArray(run.tries)) return false;
  if (!run.history.every((tries, i) => {
    const q = questionAt(run, i);
    return validTries(tries, q) && finished(tries, q);
  })) return false;
  const q = currentQuestion(run);
  if (!q) return !run.tries.length && run.selected === null && run.nextAt === null;
  if (!validTries(run.tries, q)) return false;
  const resolved = finished(run.tries, q);
  const validSelection = run.selected === null || canSelect(run, run.selected);
  return validSelection && (run.nextAt === null || (resolved && Number.isFinite(run.nextAt)));
}

function canSelect(run, choice) {
  const q = currentQuestion(run);
  return q && q.type !== "command" && !finished(run.tries, q) && validChoice(choice) && !run.tries.includes(choice);
}

function submissionHint(run, value) {
  const q = currentQuestion(run);
  if (q.type !== "command") return canSelect(run, value) ? "" : "chooseFirst";
  const key = typeof value === "string" && commandKey(value);
  if (!key) return "typeFirst";
  if (run.tries.some(previous => commandKey(previous) === key)) return "duplicate";
  return "";
}

function checkAnswer(run, now, value = run.selected) {
  const q = currentQuestion(run);
  if (!q || finished(run.tries, q) || submissionHint(run, value)) return false;
  run.tries.push(value);
  run.selected = null;
  if (finished(run.tries, q)) {
    const answer = q.type === "command" ? q.answer : q.options.find(option => option.id === q.answer).en;
    const wordCount = (answer + " " + q.explanation.en).split(/\s+/).length;
    run.nextAt = now + Math.max(7000, Math.round(wordCount * 290));
  }
  return true;
}

function advance(run) {
  const q = currentQuestion(run);
  if (!q || !finished(run.tries, q)) return false;
  run.history.push(run.tries);
  run.tries = [];
  run.selected = null;
  run.nextAt = null;
  return true;
}

function summarize(run) {
  const records = run.history.slice();
  const q = currentQuestion(run);
  if (q && finished(run.tries, q)) records.push(run.tries);
  const correct = records.filter((tries, index) => answeredCorrectly(tries, questionAt(run, index))).length;
  return {correct, missed: records.length - correct, completed: records.length};
}
