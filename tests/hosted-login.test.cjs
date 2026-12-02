const {test} = require('node:test');
const assert = require('node:assert/strict');
const classroom = require('../api/classroom.js');

test('Vercel ignores local demo credentials and rejects a short teacher password before contacting Auth', async () => {
  // This isolated test process has no deployment credentials.
  Object.assign(process.env,{
    VERCEL:'1', SUPABASE_URL:'http://127.0.0.1:54321', SUPABASE_PUBLISHABLE_KEY:'test',
    TEACHER_EMAIL:'teacher@example.invalid', LOCAL_DEMO_ENABLED:'true',
    LOCAL_DEMO_PASSWORD:'short', LOCAL_TEACHER_PASSWORD:'test-only-strong-local-password'
  });
  const req={method:'POST',headers:{host:'127.0.0.1','content-type':'application/json'},
    socket:{remoteAddress:'127.0.0.1'},body:{action:'login',username:'admin',password:'short'}};
  const res={setHeader(){},end(value){this.data=JSON.parse(value);}};
  await classroom(req,res);
  assert.equal(res.statusCode,401);
  assert.equal(res.data.error,'loginFailed');
  req.body.password = 'a'.repeat(20);
  await classroom(req,res);
  assert.equal(res.statusCode,401);
  assert.equal(res.data.error,'loginFailed');
});

test('expired anonymous credentials can enroll a fresh run and cannot reassign an existing run', async t => {
  Object.assign(process.env,{VERCEL:'1',SUPABASE_URL:'https://classroom.example.invalid',SUPABASE_PUBLISHABLE_KEY:'test-key'});
  const calls=[];
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(url.pathname);
    if (url.pathname==='/auth/v1/token') return Response.json({}, {status:400});
    assert.equal(url.pathname,'/auth/v1/signup');
    return Response.json({access_token:'test-access',refresh_token:'test-refresh',expires_in:3600});
  });
  const req={method:'POST',headers:{host:'quiz.example.invalid','content-type':'application/json',
    cookie:'quiz_student_refresh=expired-test-cookie'},body:{action:'report'}};
  const res={setHeader(){},end(){}};
  await classroom(req,res);
  assert.equal(res.statusCode,401);
  assert.deepEqual(calls,['/auth/v1/token']);
  req.body={action:'studentSession'};
  await classroom(req,res);
  assert.equal(res.statusCode,200);
  assert.deepEqual(calls,['/auth/v1/token','/auth/v1/token','/auth/v1/signup']);
});
