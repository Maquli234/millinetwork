// Vercel Node function. The public key and the caller's Supabase JWT are sufficient.
const loopback = host => ['localhost', '127.0.0.1', '[::1]'].includes(host);
const fail = (status, code) => Object.assign(new Error(code), {status, code});
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

module.exports = async function classroom(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vary', 'Cookie');
  function send(status, data) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(data));
  }
  try {
    if (req.method !== 'POST' || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw fail(405,'badRequest');
    const host = new URL('http://' + req.headers.host);
    if (req.headers.origin && new URL(req.headers.origin).host !== host.host) throw fail(403,'denied');
    const url = new URL(process.env.SUPABASE_URL);
    const key = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!key || (!loopback(url.hostname) && url.protocol !== 'https:')) throw fail(503,'unavailable');
    const local = !process.env.VERCEL && loopback(host.hostname) && loopback(url.hostname)
      && ['127.0.0.1','::ffff:127.0.0.1','::1'].includes(req.socket.remoteAddress);
    const secure = !!process.env.VERCEL || !loopback(host.hostname);
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const {action} = body;
    const teacher = ['login','logout','dashboard','timeline'].includes(action);
    const prefix = teacher ? 'quiz_teacher_' : 'quiz_student_';
    const cookies = Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map(s => {
      const i=s.indexOf('='); return [s.slice(0,i),s.slice(i+1)];
    }));
    function sessionCookies(session) {
      const cookie = (name, value, age) => prefix + name + '=' + encodeURIComponent(value) +
        '; Path=/api/classroom; HttpOnly; SameSite=Strict; Max-Age=' + age + (secure ? '; Secure' : '');
      res.setHeader('Set-Cookie', [
        cookie('access', session?.access_token || '', session ? Math.max(1, session.expires_in - 60) : 0),
        cookie('refresh', session?.refresh_token || '', session ? 60*60*24*365 : 0)
      ]);
    }
    async function upstream(path, payload, token, method='POST') {
      const headers = {apikey:key, 'Content-Type':'application/json'};
      if (token) headers.Authorization = 'Bearer ' + token;
      const response = await fetch(new URL(path,url), {method, headers, redirect:'error',
        body: payload === undefined ? undefined : JSON.stringify(payload), signal:AbortSignal.timeout(12000)});
      if (!response.ok) {
        const code = response.status === 429 ? 'rateLimited' : response.status >= 500 ? 'unavailable' :
          response.status === 401 ? 'signInAgain' : response.status === 403 ? 'denied' : 'badRequest';
        throw fail(response.status,code);
      }
      const data = await response.text();
      return data ? JSON.parse(data) : null;
    }
    const rpc = (name,args,token) => upstream('/rest/v1/rpc/'+name,args,token);
    let access = cookies[prefix+'access'];
    const refresh = cookies[prefix+'refresh'];
    async function renew() {
      if (!refresh) throw fail(401,'signInAgain');
      try {
        const session = await upstream('/auth/v1/token?grant_type=refresh_token',{refresh_token:refresh});
        sessionCookies(session); access=session.access_token;
      } catch (error) {
        if ([400,401,403].includes(error.status)) throw fail(401,'signInAgain');
        throw error;
      }
    }
    async function authorized(work) {
      if (!access) await renew();
      try { return await work(access); }
      catch (error) {
        if (error.status !== 401) throw error;
        await renew(); return work(access);
      }
    }
    async function requireTeacher(token) {
      if (await rpc('quiz_is_teacher',{},token) !== true) throw fail(403,'denied');
    }
    if (action === 'login') {
      if (body.username !== 'admin' || typeof body.password !== 'string') throw fail(401,'loginFailed');
      let password=body.password;
      if (local && process.env.LOCAL_DEMO_ENABLED === 'true' && password === process.env.LOCAL_DEMO_PASSWORD)
        password=process.env.LOCAL_TEACHER_PASSWORD;
      if (!password || password.length < 14) throw fail(401,'loginFailed');
      if (!local && ![/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9\s]/].every(pattern => pattern.test(password)))
        throw fail(401,'loginFailed');
      if (!process.env.TEACHER_EMAIL) throw fail(503,'unavailable');
      let session;
      try { session=await upstream('/auth/v1/token?grant_type=password',{email:process.env.TEACHER_EMAIL,password}); }
      catch (error) { if ([400,401,403].includes(error.status)) throw fail(401,'loginFailed'); throw error; }
      await requireTeacher(session.access_token);
      sessionCookies(session);
    } else if (action === 'logout') {
      try { await authorized(token=>upstream('/auth/v1/logout?scope=local',undefined,token)); }
      catch (error) { if (error.status !== 401) throw error; }
      finally { sessionCookies(null); }
    } else if (action === 'studentSession') {
      // Called for enrollment only. Reports for an existing run always require
      // the original owner, even if that session can no longer be refreshed.
      if (!access && refresh) {
        try { await renew(); }
        catch (error) { if (error.status!==401) throw error; }
      }
      if (!access) {
        const session=await upstream('/auth/v1/signup',{data:{}});
        sessionCookies(session);
      }
    } else if (action === 'start') {
      if (!uuid(body.id) || typeof body.name !== 'string' || !body.name.trim() || body.name.length>64) throw fail(400,'badRequest');
      await authorized(token=>rpc('quiz_start',{p_run:body.id,p_name:body.name.trim(),p_question:body.question,p_visibility:body.visibility},token));
    } else if (action === 'report') {
      await authorized(token=>rpc('quiz_report',{p_run:body.run,p_id:body.id,p_kind:body.kind,p_question:body.question,
        p_visibility:body.visibility,p_at:body.at},token));
    } else if (action === 'dashboard' || action === 'timeline') {
      const offset=body.offset ?? 0;
      if (!Number.isSafeInteger(offset) || offset<0 || (action==='timeline' && !uuid(body.run))) throw fail(400,'badRequest');
      const path = action === 'dashboard'
        ? 'quiz_runs?select=id,username,question,visibility,hidden_count,finished,updated_at&order=created_at.desc,id'
        : 'quiz_visibility_events?select=id,question,visibility,occurred_at&run_id=eq.'+body.run+'&order=occurred_at,id';
      const rows = await authorized(async token=>{
        await requireTeacher(token);
        return upstream('/rest/v1/'+path+'&limit=200&offset='+offset,undefined,token,'GET');
      });
      return send(200,{rows,now:Date.now()});
    } else throw fail(400,'badRequest');
    send(200,{ok:true});
  } catch (error) {
    send(error.status || 503,{error:error.code && error.status ? error.code : 'unavailable'});
  }
};
