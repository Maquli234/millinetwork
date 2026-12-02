# Still Got The Blues

An English/Azerbaijani classroom quiz with 43 multiple-choice questions, seven typed-command questions, and three attempts per question. Students enter a classroom username at `/`. Teachers sign in at `/admin`.

## Set up Supabase

1. In the [Supabase Dashboard](https://supabase.com/dashboard), choose **New project**, select your organization and region, enter a project name, and generate a database password. Save the database password privately and wait for provisioning. Under **Project Settings → Data API**, enable the Data API and include `public` among its exposed schemas. Keep `quiz_private` outside the exposed schemas.
2. In **Authentication → Sign In / Providers**, enable anonymous sign-ins, allow new users to sign up, and enable the Email provider for the teacher. In the password security settings, require at least 14 characters and select the digits, uppercase, lowercase, and symbols policy. Use a password manager to generate the teacher password. Anonymous sign-ins use an authenticated user ID and are subject to an IP-based signup rate limit. Set the anonymous signup limit under **Authentication → Rate Limits** for your expected classroom size, since signup requests travel through the Vercel function. [Anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous) · [Password settings](https://supabase.com/docs/guides/auth/password-security)
3. Open **SQL Editor → New query**. Paste the complete contents of [the classroom migration](supabase/migrations/202612020001_classroom.sql) and run it once. Alternatively, link the Supabase CLI to this project and run `supabase db push` to apply and record the migration. Use one migration method per database.
4. Open **Authentication → Users → Add user → Create new user**. Enter an email address you control, set the strong password, and enable **Auto Confirm User**. Copy the new user's **User UID**. In the SQL Editor, replace the placeholder below with that exact UUID and run the query. The dashboard login name is `admin`. The server maps it to this user's email.

   ```sql
   insert into quiz_private.teachers (user_id)
   values ('REPLACE_WITH_TEACHER_AUTH_USER_UUID'::uuid)
   on conflict do nothing;
   ```

5. Copy the project's URL and **publishable** API key from the project's **Connect** dialog or **Settings → API Keys**. The legacy `anon` key is also supported. The application calls Supabase with the signed-in user's token. The database checks teacher membership for reads and anonymous ownership for writes. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys) · [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)

## Configure the existing Vercel project

1. In **Settings → Environment Variables**, add the following to **Production**. For Preview deployments, use the corresponding values from a separate test project. [Vercel environment variables](https://vercel.com/docs/environment-variables/managing-environment-variables)

   | Variable | Value and exposure |
   | --- | --- |
   | `SUPABASE_URL` | Project URL, such as `https://YOUR_PROJECT_REF.supabase.co`. Safe for a browser. |
   | `SUPABASE_PUBLISHABLE_KEY` | Publishable or legacy anon key. Safe for a browser when the migration and policies are applied. |
   | `TEACHER_EMAIL` | Provisioned teacher's email address. Keep in the server environment. |

   This app reads all three in the Vercel function. The teacher enters their production password on the HTTPS login form. Supabase Auth maintains the password hash. Production needs no password environment variable, service-role key, secret API key, database password, or JWT signing secret. Keep privileged credentials out of browser code, Git, and chat.

2. Set the repository root as the **Root Directory**, use framework preset **Other**, and select **Node.js 22 or 24**. The checked-in [Vercel configuration](vercel.json) runs `node scripts/build.mjs`, serves the public files from `dist`, and routes `/admin` to the login page. Keep the root `api/` directory in the deployment so Vercel also builds the Node function. No npm dependencies are required.
3. Deploy the updated project or redeploy after changing environment variables. Open `https://YOUR-DEPLOYMENT/admin`, enter `admin` and your teacher password, then open the root URL in a separate browser profile for a student. Keep the same student-facing origin to preserve existing browser saves.

## Local demo

Use Node.js 22+ and Docker with the Supabase CLI. Run the following from the repository root. The checked-in CLI configuration enables local anonymous sign-ins. A newly initialized local database applies the versioned migration. For an existing local database, apply pending migrations with `supabase migration up --local`.

```sh
supabase start
supabase status
cp .env.example .env.local
```

1. Open the **Studio URL** printed by the CLI (normally `http://127.0.0.1:54323`). Provision the teacher in local Studio and authorize their UUID as described above. Give this local Auth account its own strong password.
2. Edit the ignored `.env.local` file. Set `SUPABASE_URL` to the local API URL (normally `http://127.0.0.1:54321`), `SUPABASE_PUBLISHABLE_KEY` to its public key, and `TEACHER_EMAIL` to the local teacher email.
3. To enable **admin/admin** explicitly, set `LOCAL_DEMO_ENABLED=true`, set `LOCAL_DEMO_PASSWORD` to `admin`, and set `LOCAL_TEACHER_PASSWORD` to the actual local teacher password in that same file. The server exchanges the demo password for a real local Supabase Auth session. This mapping requires a loopback request, a loopback Supabase URL, and an environment outside Vercel. Leave all three demo variables unset on Vercel.
4. Start the app. Open [the local quiz](http://127.0.0.1:3000/) and [the local dashboard](http://127.0.0.1:3000/admin). Restart the local server after editing static files so its build output is refreshed.

   ```sh
   node --env-file=.env.local scripts/dev.mjs
   ```

## What is saved and reported

- The existing `blues-lab.quiz.v1` save, language preference, command drafts, grading rules, and legacy question slots remain compatible. An existing student enters a classroom username once to associate that run. A refresh resumes it. Restarting creates a new run ID and returns to student entry.
- Supabase stores the run ID, anonymous owner ID, classroom username, question number, completion, latest visibility, update times, and visibility transitions. Answer choices, typed commands, and scores stay in the browser. Students can use the same classroom username. Teacher membership is assigned by Auth UUID in a private table.
- The first start needs a connection. Once enrolled, the loaded quiz grades locally during outages. A local outbox retains unsent observations across refresh and restart. Retries reuse each event UUID. Keep the same browser profile, site storage, and session cookies to resume the anonymous identity.
- Only a browser `visibilitychange` produces a timeline entry. Initial page state, heartbeats, and question updates refresh the run snapshot. A hidden transition increments the count once. A tab switch, minimized browser, or locked phone can hide the page. Browsers may also report the old document as hidden during a refresh. The timeline records the visibility change without assigning a cause. These events have no scoring effect. Recording ends when the last question is resolved. Pending observations can still be delivered.
- The dashboard polls every four seconds. Each active quiz normally sends a heartbeat every 30 seconds. After 90 seconds without an update, or if a dashboard read fails, the connection status becomes **Connection unknown** while the last reported visibility and update time remain visible. A suspended phone or throttled background tab can also become stale. Timeline times use the student's reported event time, displayed in the teacher browser's local time zone. The last update time comes from the database.
- Both session types use separate HttpOnly, SameSite cookies scoped to `/api/classroom`. Hosted cookies also require HTTPS. Every dashboard request checks the signed-in teacher, and the table policies independently check the database-managed teacher list. Removing a UUID from `quiz_private.teachers` revokes dashboard access on the next read.

## Verify locally

The [browser integration test](tests/classroom_e2e.py) uses Chromium, its matching ChromeDriver, Python 3 and Selenium 4. Run it against a disposable local project. It creates two anonymous users named `admin` and exercises the app with a third, signed-in teacher profile. Enter the local test password privately when prompted.

```sh
export TEST_ORIGIN=http://127.0.0.1:3000
export TEST_SUPABASE_URL=http://127.0.0.1:54321
export TEST_PUBLISHABLE_KEY=YOUR_LOCAL_PUBLISHABLE_KEY
python3 tests/classroom_e2e.py
```

Run `node --test tests/*.cjs` for the hosted password guard and quiz grading checks. The grading tests exercise all 50 slots, saved attempts, and scoring after a third answer.

The browser test checks independent same-name runs, direct API and database read denial, cross-run write denial, automatic dashboard updates, an actual tab switch and return, retry deduplication, refresh, the 90-second connection timeout, offline answers and replay, both languages, all seven command questions, completion and logout. The automated browser test is restricted to a disposable loopback deployment.

### Check the deployed app

1. Open the deployed `/admin` in a teacher browser profile. Check that `admin/admin` is refused, then sign in with your configured password.
2. Open the quiz in two independent browser profiles, use the same classroom username, and start one in each language. In the dashboard, identify the two rows by the run reference below each name.
3. Switch away from the first student's tab and return once. After the next dashboard update, open its row and check the hidden and visible entries, their question numbers, and the single increase in its hidden count. Check that the second row's count stayed the same.
4. Answer a question, refresh the student page, and confirm the run reference and saved progress. With the quiz loaded, disconnect, answer another question, and reconnect to verify delivery.
5. From the student tab's browser console, run the following read-only request. Expect HTTP 401 or 403. Log the teacher out, then refresh `/admin` and verify that it asks for a login.

   ```js
   await fetch('/api/classroom', {
     method: 'POST',
     headers: {'Content-Type': 'application/json'},
     body: JSON.stringify({action: 'dashboard'})
   }).then(response => response.status)
   ```

## Work with Codex

In VS Code Extensions, install **Codex – OpenAI’s coding agent** from **OpenAI**. Open its panel, sign in with your ChatGPT account and start a chat with this folder open.

Example prompt:

> Replace one Linux networking question in questions.js with a different command-output scenario. Keep the Linux topic at seven questions and the quiz at 50. Check the answer index and explanation after editing.

[Official extension on the VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=openai.chatgpt)

## Find the code

| File | What you can edit |
| --- | --- |
| `questions.js` | The seven topics, 43 multiple-choice questions, seven typed-command tasks, explanations and terminal samples. Legacy slots let existing runs finish the original quiz. |
| `language.js` | English and Azerbaijani interface text and the language preference. |
| `reporting.js` | Student enrollment, visibility transitions and offline delivery. |
| `api/classroom.js` | Supabase Auth sessions and authorized classroom requests. |
| `admin.html`, `admin.js` | Bilingual teacher sign-in, run list and timeline. |
| `engine.js` | Text-only command grading, attempts, completion rules and score calculation. |
| `app.js` | Rendering, browser saves, answer checking, keyboard controls and missed-question review. |
| `index.html` | Page structure, banner and lab guide. |
| `styles.css` | Colors, typography, responsive layouts and feedback states. |
| `assets/` | The network-node logo and responsive topology illustrations. |
