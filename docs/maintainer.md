# Maintainer guide

For the maintainer only (DOC-5); not part of the in-app guide. Every recurring
task, with its steps or a link to them.

## The setup at a glance

| What | Where |
|---|---|
| The app | `https://awt-inventory.web.app`, Firebase project `awt-inventory` (Blaze plan), region `us-east4` |
| Database | Cloud Firestore, `(default)` database, `us-east4` |
| Server code | Cloud Functions in `functions/` (`onReportCreated`, `retryReports`, `nightlyBackup`), running as the service account `awt-functions` |
| Backups | Project `awt-inventory-backup`, bucket `awt-inventory-backups`: see [restore-runbook.md](restore-runbook.md) |
| Error reports | Sentry, organization `craig-vogel`, project `awt-inventory` |
| Player reports | Private repository `dochavok/awt-inventory-reports`, through the GitHub App "AWT Inventory Reports"; account problems by email through Resend |
| Deploys | `.github/workflows/deploy.yml`, through the `production` environment |

Every account, its cost and where its secrets are kept is recorded in the
brain's `services.md`, never here.

## Costs

Costs are recorded in the brain's `services.md` (NF-5): update it when a cost
changes. A budget alert at $5 a month is set on the billing account (Google
Cloud console → Billing → Budgets & alerts), covering both projects, with
promotional credits left out so it tracks real use. If the alert fires, check
Billing → Reports for which service grew.

## Deploying

Merging a pull request to `main` is deploying to production: CI runs on `main`,
and once it passes, the Deploy workflow builds the app with the `production`
environment's settings and runs `firebase deploy` for the app, the Cloud
Functions and the Firestore rules. Watch it in the repository's Actions tab.

To undo a bad release, revert its pull request: the revert deploys the same
way. A change to the database's shape can't be undone by a revert alone; see
[restore-runbook.md](restore-runbook.md).

The `production` environment holds:

| Kind | Name | What |
|---|---|---|
| Variable | `VITE_FIREBASE_API_KEY` | The web app's config (Firebase console → Project settings → Your apps). Identifies the project; not a secret |
| Variable | `VITE_FIREBASE_PROJECT_ID` | Same place, `projectId` |
| Variable | `VITE_FIREBASE_APP_ID` | Same place, `appId` |
| Variable | `VITE_SENTRY_DSN` | Sentry → project settings → Client Keys (DSN). Not a secret |
| Secret | `GCP_WORKLOAD_IDENTITY_PROVIDER` | The Workload Identity provider's full name (one-time setup, below) |
| Secret | `GCP_DEPLOY_SERVICE_ACCOUNT` | `github-deploy@awt-inventory.iam.gserviceaccount.com` |

`firebase.json`'s `Content-Security-Policy` (NF-16) names where the app may connect, including the Sentry DSN's region (`*.ingest.us.sentry.io` in `connect-src`). It has no `frame-src`, so frames may come only from the app's own address. The app uses the address it was opened at as Google sign-in's domain (`src/app/firebase-config.ts`), so sign-in's page is always on it. Each address the app is served at needs `https://<address>/__/auth/handler` in the web OAuth client's authorised redirect URIs (Google Cloud console → APIs & Services → Credentials → Web client (auto created by Google Service)); `awt-inventory.web.app`'s was added for 0.15.1, and `awt-inventory.firebaseapp.com`'s is there by default. Any other address (a Hosting preview channel, a custom domain) needs both its own redirect URI and an entry in Firebase console → Authentication → Settings → Authorised domains, for that exact address (neither takes wildcards, and each preview channel has its own), and Hosting must serve it, since the handler is Hosting's page: Google sign-in can't be tried on a local preview of a live build. Changing the DSN's region, or adding a service the app talks to, needs the policy changed in the same PR, or error reports or that service stop working. After a deploy that changes the policy, check the live headers with `curl -I https://awt-inventory.web.app/` and sign in with Google once.

## Changing reference data, and rebuilding the skill list

The reference data is the YAML in `data/`: level chart, slot kinds, rarities,
suggestions, skills and skill grants. Change it by pull request; CI checks
every file (RD-4). An entry leaving the game is marked `retired: true`, never
deleted (RD-3). Raising the level cap means adding rows to `level-chart.yaml`
(RD-5).

The skill list (`data/skills.yaml`) is the app's own source (RD-6): it was
built on 2026-11-17 from the updated skill sheets. Change a skill there, by
pull request, never by rebuilding it from the Warrior, Rogue and Mage
artifacts: the file is the source, and keeping the artifacts in step with
it is a separate task. The game's owner agreed (Q10) to the card text and the level chart's
numbers being kept in this public repository; they remain the owner's (RD-8).

A skill changes in one of two ways (SK-9):

- **A minor change** (a clarification or adjustment, a new name or tree):
  edit the skill in place, keeping its `id`. Every character shows the change
  straight away.
- **A major change** (what the skill does changes): add the new card with a
  new `id`, and mark the old skill `retired: true` with `replacedBy:` the new
  ID. Skills merged into one each name that one ID; a skill split into several
  names each of them, as `replacedBy: [bane, jinx]`. Keep the old skill's
  entry and its grants in `skill-grants.yaml`: characters keep the old skill,
  with its text and grants, until their player accepts the replacement on the
  Skills screen. Never change or reuse an old `id`. CI refuses a `replacedBy`
  on a skill that isn't retired, or naming the skill itself, a retired skill,
  or one skill twice (RD-4): when a replacement is itself replaced later,
  point the older links to the newest card. If a replacement is retired with
  nothing replacing it (or its trees are), take it out of the older skills'
  `replacedBy`, and remove the field only when nothing is left: characters
  still holding such a skill then lose the notice, and it shows "No longer in
  the list".

Card text is shown in the app while `SHOW_SKILL_TEXT` is `true` in
`src/app/settings.ts`. To turn it off (for example, if the owner withdraws
agreement), set it to `false` and deploy: skills are then shown without their
text, and the printable sheet can't include it (SK-2). In the same pull
request, update the guide pages that promise card text (`docs/skills.md`,
`docs/search-and-export.md`). The browser test "a skill taken shows its card
text from the skill list" (SK-2) then fails, and CI blocks the deploy, so
change SK-2 and that test first, by the test-change rule (TF-6). Turning it
off only hides the text: if the owner
also wants the game content out of this repository, that changes RD-8, so
agree the requirement first (the browser tests read skills from `data/`).

## Stopping new sign-ups

From release 1.0 anyone with a verified email can sign up (NF-13). To stop
new sign-ups for a while (a flood of accounts, say), use the sign-in
service's own setting; nothing in the app or the database changes.

1. **Stop:** Firebase console → Authentication → Settings → User actions →
   untick **Enable create (sign-up)** → Save.
2. **Restart:** tick it again and save. Sign-ups work again at once.

While it's off, players who already have an account aren't affected: they
still sign in with their email and password or with Google. Anyone trying
to make an account, with an email or a Google account the app doesn't know,
is told "Sign-up is closed for now. Try again later." A sign-up already
made but still waiting for its email to be verified is finished as usual.

Leave **Enable delete** in the same section ticked: deleting an account in
the app (AC-5) needs it. With it off, deleting an account removes the
player's records and then fails to remove their sign-in, so the records are
lost and the player sees an error.

Before 1.0 sign-up was invite-only, from the `invites` collection in
Firestore. The app no longer reads it and nobody can read it from the app,
but it still holds the invited addresses: delete it in the console once it's
decided it isn't needed.

## Removing a player

Any verified email can sign up (NF-13), so a removed player could sign up
again with another address; turning off their sign-in is what removes them.

1. **Turn off their sign-in:** Firebase console → Authentication → Users →
   search by email → ⋮ → **Disable account**. They can't sign in again. A
   phone already signed in keeps working until its sign-in runs out, within
   an hour; after that the server refuses it. A phone keeps its own copy of
   their records (NF-3), which can't be wiped from here.
2. **Take down their trade listings:** these live outside their records, in
   `listings`, and show their display name to every player. Firestore
   Database → Query Builder, collection `listings`, **WHERE** `ownerUid` ==
   their uid; delete each one found. Run it even before trading arrives: the
   database already accepts listings. Run it again an hour after step 1,
   since a phone still signed in can add listings until then.
3. **Their records** (characters, entries, history, titles, reports) stay
   until the account is deleted (AC-5). Re-enabling the account brings their
   records back, but not the listings deleted in step 2.
4. **If their records must go too** (the player asks, or it's decided), run
   from the repository, after checking the uid in Authentication:
   `npx firebase firestore:delete users/<uid> --recursive --project awt-inventory`,
   then delete the user in Authentication. With step 2, that removes what
   deleting the account in the app removes (AC-5). This changes production
   data and can't be undone, except from a backup: copies stay in the nightly
   backups for 30 days (NF-10) and in Firestore's own daily backups for 7.
5. **Their reports' issues** in `awt-inventory-reports` stay; they hold only
   the kind, version, number and ID. Close them as usual.

## Applying a DM's answer

When a DM answers a question in `dm-rule-questions.md`, follow the test-change
rule (TF-6) from step 2 in `CLAUDE.md`: fix the requirements to say how the app
should behave, fix the tests that depend on the question (they name it, e.g.
`Q1`), commit both together naming the requirement, then fix the code. Move the
question to the answered list with the answer and the date.

## Reviewing Dependabot pull requests

Dependabot opens weekly pull requests for the root packages, the Cloud
Functions' packages (`functions/`) and the GitHub Actions; minor and patch
updates come grouped, major updates one at a time. Batch the open ones into one
pull request so `main` deploys once, and let CI run every check on it. Read a
major update's release notes before merging; close it if it isn't wanted yet
(for example TypeScript 7 waits for a typescript-eslint that supports it).

**An update to `firebase`** needs one extra check. On phones the app warms up
Google sign-in in the background through Firebase's internal entry point
(`@firebase/auth/internal`, in `src/platform/firebase-auth.ts`, NF-4), so that
Google sign-in's window opens straight from the tap. That entry point isn't
covered by Firebase's version promises. CI's NF-16 browser test fails if the
warm-up stops, but not if the update installs a second copy of
`@firebase/auth`: the warm-up would then prepare a copy sign-in doesn't use,
and phones could block Google's window. After `npm ci` on the update's branch,
`npm ls @firebase/auth` must list one version only.

Security alerts arrive on their own. If the flaw is in code the app doesn't run
(a test tool, or a server-side flaw in a package used only as a client),
dismiss it as "vulnerable code not used" and record why in the brain.

## Checking the app is running, and reading its error reports

- **The app:** open `https://awt-inventory.web.app` and sign in.
- **Error reports (NF-12):** Sentry → Issues, project `awt-inventory`. Each
  issue is an error from players' phones, scrubbed of game records, the
  player's display name and email, and other email addresses in the usual
  form. Refusals players are shown (a full slot, a name in use) are
  never reported; a change the server refused while syncing is.
- **Server errors:** Firebase console → Functions → a function → Logs, or
  Google Cloud console → Error Reporting. The functions never log report text.
- **Deploys:** the repository's Actions tab, workflow "Deploy".

## Reading code scanning alerts

CodeQL (`.github/workflows/codeql.yml`) checks the app's code and the
workflows on every push to `main` and every Monday morning (NF-11). Its
findings are listed under the repository's **Security → Code scanning**, which
only people with write access can see. Look there after each merge and once a
week, alongside Dependabot.

- **A real finding is a security weakness:** never describe it in a public
  issue, pull request, commit message, branch name or code comment. Record it
  privately (a draft security advisory, under **Security → Advisories**), then
  fix it under a neutral description. The alert closes itself once a scan of
  `main` no longer finds it.
- **A false positive or a risk accepted on purpose:** dismiss it with the
  matching reason and a short private comment.
- **Never let it run on pull requests:** there its findings would be posted on
  the pull request for anyone to read. A test fails if a workflow that runs
  CodeQL is started by a pull request.

## Backups and restoring

The database is exported every night at 03:00 UTC to the backup project and
kept 30 days; Firestore's built-in daily backups are kept 7 days as well. How
to check them, restore and test a restore: [restore-runbook.md](restore-runbook.md).

## Renewing secrets

None of the secrets expire. Replace one if it may have leaked, and when an
account changes. They're kept in Google Cloud's Secret Manager in the app's
project:

| Secret | What | From |
|---|---|---|
| `GITHUB_APP_PRIVATE_KEY` | The GitHub App's private key (`.pem`) | GitHub → Settings → Developer settings → GitHub Apps → AWT Inventory Reports → Private keys |
| `RESEND_API_KEY` | Resend API key `awt-inventory`, sending access only | Resend → API Keys |
| `MAINTAINER_EMAIL` | Where account-problem emails go | Must be the address the Resend account was made with: Resend sends from its shared address only to that one |

To replace one, from a PowerShell window in the repository folder (the value is
read from a file, so it never goes through the clipboard or history):

```powershell
npx firebase functions:secrets:set GITHUB_APP_PRIVATE_KEY --data-file "C:\path\to\new-key.pem" --project awt-inventory
```

Then re-run the latest Deploy workflow run (Actions → Deploy → Re-run jobs), so
the functions pick up the new version, delete the file, and revoke the old key
at its source (GitHub: delete the old private key; Resend: delete the old API
key). `npx firebase functions:secrets:prune --project awt-inventory` removes
versions no function uses any more. Record the change in `services.md`.

The deploy itself has no secret to renew: GitHub signs in to Google Cloud
through Workload Identity Federation.

## Answering reports

Players send reports from the app (SP-1), at most 15 a day, counted on the UTC
day each was written (or the day it arrived, if written over a day before). The
database refuses a report over the limit: each report is written with its
day's count, `users/{uid}/reportDays/{day}`, which goes up by one, and the
rules refuse a 16th. The server checks the limit too, with its own counts in
`reportCounts/` (one per sender per day), and marks a report over it
`not-sent` without passing it on.

- **Missing or wrong skills, bugs and ideas (SP-2)** become issues in the
  private repository `dochavok/awt-inventory-reports`, labelled with their kind.
  An issue holds only the report's kind, app version, number and ID: read the
  subject and message in the database (below). Answer by fixing the data or
  the code by pull request; close the issue when it's released. Players aren't
  told through GitHub: they never see the repository.
- **Account problems (SP-3)** come by email from `onboarding@resend.dev`,
  holding only the report number and ID. Add that sender to your contacts so it
  isn't filed as spam.
- **Reading a full report:** the email or issue gives only the report number
  and the report's ID. Firebase console → Firestore Database → switch from
  Panel View to **Query Builder** (Panel View doesn't list reports). Query the
  collection group `reports`, add a **WHERE** clause with field `number`, type
  **number** (not string), and the report number as the value. The result's
  path is `users/{uid}/reports/{id}`, and `{uid}` is the sender. Check that
  `{id}` is the ID the email or issue gives. Their `users/{uid}` document has
  their display name and email for a reply. Authentication → Users, searched
  by that uid, shows how they sign in and when they last did. Look only for
  support the player asked for (PV-3).
- **More than one report with the same number:** phones pick numbers at
  random, so two reports can share one. Use the report whose `{id}` matches
  the email or issue. Before acting on an account change any of them asks
  for, check with the player who sent it. If two reports have both the same
  number and the same ID, check with both players before acting on either.
- **A report that wasn't delivered** (GitHub or Resend down) waits in
  `reportQueue` and is retried every hour. Each failed try logs "Report …
  not delivered yet", and the server alert (setup step 10) emails you. One
  that keeps failing for a day points to a broken secret or account: read
  `retryReports`' logs. "GitHub refused POST /repos/…/issues: 404" means the
  App isn't installed on
  `awt-inventory-reports` (GitHub → Settings → Applications → AWT Inventory
  Reports → Configure → Repository access: only that repository).
- **A report kept back by the limit** logs "Report … (ID …) not sent: its
  sender reached the day's limit of 15", which the alert emails you about
  too. Since 0.10.7 the database refuses these first, so a line like this
  is worth a look: find the sender from the report's number and ID as
  above. The same ID logged again is the same report, retried because
  marking it failed, not another one; the retry counts it on the report's
  own day, so it stays kept back after midnight too.

## Updating the guide

The in-app guide is the Markdown in `docs/` (everything except this file and
the restore runbook). When a pull request changes how the app behaves, update
the pages that describe it in the same pull request (DOC-3). Examples of the
app's output are generated from the sample character in `docs/sample/`: run
`npm run docs:write` and commit the result; CI fails if they're stale (DOC-4).
After checking a whole page against the app, set its `reviewed:` line to that
day (DOC-6).

**The JSON format's version.** `FILE_FORMAT_VERSION` in `src/rules/import.ts`
is the version of the JSON export and import format (EX-4, IM-1), shared by the
export, the import, the template and the JSON Schema. When a pull request
renames or removes a field, or changes what one holds, bump it, say in the
Search and export page what changed, and make the import read the older
version too: today it accepts only the current one, so players' saved backups
would stop importing. Adding an optional field or a new allowed
value (a slot kind, a rarity) needs no bump: older files stay valid. Nothing
checks this automatically, so check it when reviewing.

## One-time setup

Done once when the project was created (M3), and kept here to rebuild it. Run
in Cloud Shell as the project owner.

```bash
APP=awt-inventory
BACKUP=awt-inventory-backup
BUCKET=awt-inventory-backups
REGION=us-east4
REPO=dochavok/awt-inventory
APP_NUMBER=$(gcloud projects describe $APP --format='value(projectNumber)')
FUNCTIONS_SA=awt-functions@$APP.iam.gserviceaccount.com
DEPLOY_SA=github-deploy@$APP.iam.gserviceaccount.com
COMPUTE_SA=$APP_NUMBER-compute@developer.gserviceaccount.com
```

**1. APIs**

```bash
gcloud services enable --project $APP \
  cloudfunctions.googleapis.com run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com eventarc.googleapis.com pubsub.googleapis.com \
  cloudscheduler.googleapis.com secretmanager.googleapis.com firestore.googleapis.com \
  firebaserules.googleapis.com firebasehosting.googleapis.com firebaseextensions.googleapis.com \
  iamcredentials.googleapis.com sts.googleapis.com cloudresourcemanager.googleapis.com \
  cloudbilling.googleapis.com
gcloud services enable --project $BACKUP storage.googleapis.com
```

**2. The functions' service account**, with only what the functions use:

```bash
gcloud iam service-accounts create awt-functions --project $APP \
  --display-name "AWT Inventory Cloud Functions"
sleep 60  # a new account takes a minute before roles can be granted to it
for role in roles/datastore.user roles/datastore.importExportAdmin roles/eventarc.eventReceiver \
            roles/run.invoker roles/logging.logWriter; do
  gcloud projects add-iam-policy-binding $APP --member serviceAccount:$FUNCTIONS_SA \
    --role $role --condition None --quiet > /dev/null
done
```

Bindings `firebase deploy` checks for on a first Cloud Functions deploy (it
can't add them itself, by design):

```bash
gcloud beta services identity create --service pubsub.googleapis.com --project $APP
sleep 60
gcloud projects add-iam-policy-binding $APP --condition None --quiet > /dev/null \
  --member serviceAccount:service-$APP_NUMBER@gcp-sa-pubsub.iam.gserviceaccount.com \
  --role roles/iam.serviceAccountTokenCreator
for role in roles/run.invoker roles/eventarc.eventReceiver; do
  gcloud projects add-iam-policy-binding $APP --member serviceAccount:$COMPUTE_SA \
    --role $role --condition None --quiet > /dev/null
done
```

**3. The backup bucket**, in the backup project, deleting exports after 30 days;
Firestore's service agent writes the exports:

```bash
gcloud storage buckets create gs://$BUCKET --project $BACKUP --location $REGION \
  --uniform-bucket-level-access --public-access-prevention
# The committed rule (docs/backup-lifecycle.json), from the branch or main
curl -fsSL -o backup-lifecycle.json \
  https://raw.githubusercontent.com/$REPO/${REF:-main}/docs/backup-lifecycle.json
gcloud storage buckets update gs://$BUCKET --lifecycle-file backup-lifecycle.json
gcloud beta services identity create --service firestore.googleapis.com --project $APP
sleep 60
gcloud storage buckets add-iam-policy-binding gs://$BUCKET --role roles/storage.admin \
  --member serviceAccount:service-$APP_NUMBER@gcp-sa-firestore.iam.gserviceaccount.com
```

**4. Firestore settings:** report numbers can be looked up across users, and
the server's daily report counters expire on their own. (The players' own
counts, `reportDays`, need no setting: they go with the account.)

For the report numbers: run the lookup from "Answering reports" once with any
number. Until the setting exists, Firestore refuses the query with a link to
create it. Open the link, check it names collection `reports` and field
`number`, with Ascending for Collection group, and save. Once it shows as
ready, the lookup works.

For the counters (the command may take a few minutes; Ctrl-C stops only the
waiting, and `gcloud firestore fields ttls list --project $APP` shows it):

```bash
gcloud firestore fields ttls update expireAt --project $APP \
  --collection-group reportCounts --enable-ttl
```

**5. The deploy account and Workload Identity Federation.** GitHub can use it
only from this repository, only from `main`, only in the `production`
environment:

```bash
gcloud iam service-accounts create github-deploy --project $APP --display-name "GitHub Actions deploy"
sleep 60
for role in roles/firebasehosting.admin roles/firebaserules.admin roles/cloudfunctions.developer \
            roles/cloudscheduler.admin roles/eventarc.developer roles/run.admin \
            roles/artifactregistry.admin roles/secretmanager.viewer roles/iam.securityReviewer \
            roles/serviceusage.serviceUsageConsumer roles/serviceusage.serviceUsageViewer \
            roles/firebaseextensions.viewer roles/firebase.viewer; do
  gcloud projects add-iam-policy-binding $APP --member serviceAccount:$DEPLOY_SA \
    --role $role --condition None --quiet > /dev/null
done
gcloud iam service-accounts add-iam-policy-binding $FUNCTIONS_SA --project $APP \
  --member serviceAccount:$DEPLOY_SA --role roles/iam.serviceAccountUser
# firebase deploy checks it can act as the App Engine default account before any
# functions deploy, whichever account the functions run as.
gcloud iam service-accounts add-iam-policy-binding $APP@appspot.gserviceaccount.com --project $APP \
  --member serviceAccount:$DEPLOY_SA --role roles/iam.serviceAccountUser
# Cloud Functions builds each function with Cloud Build, which runs as the
# default compute account, so the deploy must be able to act as it too.
gcloud iam service-accounts add-iam-policy-binding $COMPUTE_SA --project $APP \
  --member serviceAccount:$DEPLOY_SA --role roles/iam.serviceAccountUser

gcloud iam workload-identity-pools create github --project $APP --location global \
  --display-name "GitHub Actions"
gcloud iam workload-identity-pools providers create-oidc awt-inventory --project $APP \
  --location global --workload-identity-pool github \
  --display-name "dochavok/awt-inventory" \
  --issuer-uri https://token.actions.githubusercontent.com \
  --attribute-mapping 'google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref,attribute.environment=assertion.environment' \
  --attribute-condition "assertion.repository == '$REPO' && assertion.ref == 'refs/heads/main' && assertion.environment == 'production'"
gcloud iam service-accounts add-iam-policy-binding $DEPLOY_SA --project $APP \
  --role roles/iam.workloadIdentityUser \
  --member "principalSet://iam.googleapis.com/projects/$APP_NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/$REPO"
echo "GCP_WORKLOAD_IDENTITY_PROVIDER: projects/$APP_NUMBER/locations/global/workloadIdentityPools/github/providers/awt-inventory"
```

**6. Labels** in `awt-inventory-reports` for each report kind: `missing-skill`,
`bug`, `idea` (Issues → Labels → New label), so issues get them.

**7. Secrets:** the three in "Renewing secrets", set with
`firebase functions:secrets:set`, then give the functions' account access:

```bash
for s in GITHUB_APP_PRIVATE_KEY RESEND_API_KEY MAINTAINER_EMAIL; do
  gcloud secrets add-iam-policy-binding $s --project $APP \
    --member serviceAccount:$FUNCTIONS_SA --role roles/secretmanager.secretAccessor > /dev/null
done
```

**8. GitHub:** the `production` environment's variables and secrets (table in
"Deploying"), deployable from `main` only. Also, for Google sign-in, add
`https://awt-inventory.web.app/__/auth/handler` to the web OAuth client's
authorised redirect URIs ("Deploying" says where).

**9. The password policy** (AC-1): Firebase console → Authentication →
Settings → Password policy. Enforcement mode **Require**, so a shorter
password set earlier is refused at sign-in; minimum length 12, the same as
`PASSWORD_MIN` in `src/data/validate.ts`; no other requirements. It needs no
Identity Platform upgrade. Change the minimum only together with the app:
the sign-up form checks the same number first, and an app that doesn't know
the policy shows its refusals as "Something went wrong".

**Email enumeration protection** (AC-1): Firebase console → Authentication →
Settings → User actions → Email enumeration protection, **on** (Firebase's
default for new projects; checked 2026-11-30). Sign-in then gives the same
answer for a wrong password and an email with no account, and a password
reset doesn't say whether the account exists. The app's messages already
read the same either way, so leave it on.

**10. The server alert** (SP-2): an email, at most once a day, when a report
can't be delivered, a report is kept back by the day's limit (SP-1), or a
server function fails or is refused when it's called (by the schedule or by
a new report). For the nightly backup, that covers a run that's refused or
an export that can't start; one that starts and fails later logs nothing
here, so checking the backups now and then (Backups and restoring) still
matters.

1. Google Cloud console → Monitoring → Alerting → **Edit notification
   channels** → Email → Add new, with the maintainer's address (the same as
   `MAINTAINER_EMAIL`).
2. Logging → Logs Explorer, project `awt-inventory`, with this query:
   `(resource.type="cloud_run_revision" AND severity>=WARNING) OR (resource.type="cloud_scheduler_job" AND severity>=ERROR)`
   The functions are the project's only Cloud Run services, so the first
   part covers each of them (`onreportcreated`, `retryreports`,
   `nightlybackup`), and any function added later. It includes Cloud Run's
   own warnings for refused requests (4xx): that's how a new report or a
   schedule refused by its function shows. The second part catches a
   scheduled run that fails before it reaches its function. A stranger's
   request to a function's address is refused the same way, so an email can
   also mean only that; the logs say which. Run it over the last 30 days and
   check the services under **Resource**. If strangers' refused requests show
   up often, the filter needs narrowing: say so in an issue.
3. Actions → **Create log alert**, sending to the email channel from step 1.
   Name it "AWT Inventory server problems"; minimum time between notifications **1 day**;
   incident autoclose 7 days. Save, then send the channel a test notification.
