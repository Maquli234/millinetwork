const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// The quiz is shipped as classic browser scripts. Exercise the shipped grader and question bank.
const scripts = ['questions.js', 'engine.js'].map(name => readFileSync(path.join(__dirname, '..', name), 'utf8'));
const quiz = vm.runInNewContext(scripts.join('\n') + `\n({QUESTIONS, newRun, currentQuestion, checkAnswer, advance, validRun, summarize})`);

test('all 50 current questions and pre-command saves retain three-attempt scoring across reloads', () => {
  assert.equal(quiz.QUESTIONS.length, 50);
  assert.equal(quiz.QUESTIONS.filter(q => q.type === 'command').length, 7);
  for (const legacy of [false, true]) {
    let run = quiz.newRun();
    if (legacy) delete run.version;
    let expectedScore = 0;
    for (let index = 0; index < 50; index++) {
      const q = quiz.currentQuestion(run);
      const wrong = q.type === 'command' ? ['incorrect one', 'incorrect two', 'incorrect three'] :
        q.options.map(option => option.id).filter(id => id !== q.answer);
      const earnsPoint = index % 2 === 0;
      assert.ok(quiz.checkAnswer(run, 1, wrong[0]));
      assert.equal(quiz.checkAnswer(run, 2, wrong[0]), false);
      run = JSON.parse(JSON.stringify(run));
      assert.ok(quiz.validRun(run));
      assert.ok(quiz.checkAnswer(run, 3, wrong[1]));
      assert.ok(quiz.checkAnswer(run, 4, earnsPoint ? q.answer : wrong[2]));
      assert.equal(quiz.checkAnswer(run, 5, q.answer), false);
      assert.equal(run.tries.length, 3);
      assert.ok(quiz.advance(run));
      expectedScore += Number(earnsPoint);
      assert.equal(quiz.summarize(run).correct, expectedScore);
    }
    assert.ok(quiz.validRun(run));
    assert.equal(quiz.summarize(run).completed, 50);
  }
});
