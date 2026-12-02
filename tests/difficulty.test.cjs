const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const quiz = vm.createContext({});
for (const file of ['questions.js', 'engine.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), quiz);
}
const {QUESTIONS} = vm.runInContext('({QUESTIONS})', quiz);

test('fixed question numbers, difficulty mix, topic counts and command slots', () => {
  const counts = {easy: 0, medium: 0, high: 0};
  const topics = [8, 10, 6, 7, 6, 6, 7];
  const commands = [];
  let index = 0;
  topics.forEach((size, topic) => {
    const levels = new Set();
    for (let i = 0; i < size; i++) {
      const q = QUESTIONS[index++];
      assert.equal(q.id, 'q' + String(index).padStart(2, '0'));
      assert.equal(q.topic, topic);
      assert.ok(Object.hasOwn(counts, q.difficulty));
      counts[q.difficulty]++;
      levels.add(q.difficulty);
      if (q.type === 'command') commands.push(index);
    }
    assert.equal(levels.size, 3);
  });
  assert.equal(QUESTIONS.length, 50);
  assert.deepEqual(counts, {easy: 20, medium: 20, high: 10});
  assert.deepEqual(commands, [36, 37, 44, 45, 48, 49, 50]);
  assert.equal(QUESTIONS[0].difficulty, 'easy');
  assert.equal(new Set(QUESTIONS.slice(0, 5).map(q => q.difficulty)).size, 3);
});

test('each save format resumes, awards one point on the third try, and finishes', () => {
  for (const version of [undefined, 2, 3]) {
    let run = quiz.newRun();
    assert.equal(run.version, 3);
    run.version = version;
    for (let i = 0; i < 50; i++) {
      const q = quiz.currentQuestion(run);
      assert.ok(['easy', 'medium', 'high'].includes(q.difficulty));
      if (i === 19) assert.equal(q.options[q.answer].en, version === 3 ? 'B only' : 'A router');
      if (i === 35) assert.equal(q.id, version === undefined ? 'qlegacy36' : 'q36');
      const wrong = q.type === 'command' ? ['wrong one', 'wrong two'] :
        q.options.map(option => option.id).filter(id => id !== q.answer);
      assert.ok(quiz.checkAnswer(run, 0, wrong[0]));
      run = JSON.parse(JSON.stringify(run));
      assert.ok(quiz.validRun(run));
      assert.equal(quiz.summarize(run).correct, i);
      assert.ok(quiz.checkAnswer(run, 0, wrong[1]));
      assert.ok(quiz.checkAnswer(run, 0, q.answer));
      assert.equal(quiz.checkAnswer(run, 0, q.answer), false);
      assert.ok(quiz.advance(run));
    }
    assert.ok(quiz.validRun(run));
    assert.equal(quiz.summarize(run).correct, 50);
  }
});
