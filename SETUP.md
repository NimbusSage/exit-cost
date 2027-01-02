# Exit Cost setup and ownership checklist

This is the current owner-facing handoff. It contains no credentials or account
login details. Keep secrets in your password manager and in GitHub Actions
secrets, never in this file or a chat.

## What runs by itself

- The public `Refresh and publish` workflow tests, refreshes pricing, rebuilds,
  deploys GitHub Pages, and smoke-tests the live site nightly at 05:17 UTC.
- The private `NimbusSage/exit-cost-reports` repository can file a weekly report
  as a GitHub issue. Its latest reports are issues #1 and #2; the report says
  earnings are not visible from the code.
- The site currently builds all publishable comparisons and refuses stale data.

## Video publishing: manual, not scheduled

The repository includes the composition generator, MP4 renderer, uploader, and
publish ledger. The manual **Render and publish one short** workflow renders one
selected comparison and can either preview the upload or explicitly upload it as
**unlisted**. There is no scheduled video upload.

## A. YouTube OAuth — do this on your own computer

This step must happen on a machine with a browser. Do not run it on the headless
server: Google redirects a Desktop-app OAuth client to `127.0.0.1`, which only
works when the browser and the local listener are on the same machine.

1. On your own computer, open a terminal in this repository (adjust the path):

   ```sh
   cd ~/Projects/ExitCost
   nvm use 22
   ```

2. Use the Desktop-app OAuth client you already created. Set its values in that
   terminal. Replace the placeholders; do not paste real values into chat:

   ```sh
   export GOOGLE_OAUTH_CLIENT_ID='PASTE_YOUR_CLIENT_ID.apps.googleusercontent.com'
   export GOOGLE_OAUTH_CLIENT_SECRET='PASTE_YOUR_CLIENT_SECRET'
   ```

3. Start the one-time consent flow:

   ```sh
   node ops/youtube-auth.mjs
   ```

4. A browser window opens. Sign in to the Exit Cost channel and approve the
   request. Return to the terminal. The script prints a refresh token once.
5. Copy that token directly into the GitHub Actions secret named exactly
   `YOUTUBE_REFRESH_TOKEN` at:
   <https://github.com/NimbusSage/exit-cost/settings/secrets/actions>
   Do not paste it into a chat or commit it. Clear your terminal scrollback.
6. Add these two other secrets in the same place:
   - `GOOGLE_OAUTH_CLIENT_ID`
   - `GOOGLE_OAUTH_CLIENT_SECRET`

The requested scope is upload-only. Uploads default to **unlisted**. If Google
asks for proof of domain ownership for OAuth branding, a `github.io` address
cannot satisfy a domain-property check; use a domain you own for that step.

## B. Music track — no repository copy is needed for local rendering

**No, the MP3 does not need to be in either repository for local rendering.**
Keep the original track in a private folder on your own machine, for example:

```sh
mkdir -p "$HOME/ExitCostAssets"
# Copy your licensed original there using your normal file manager or:
# cp /path/to/your/licensed-track.mp3 "$HOME/ExitCostAssets/bed.mp3"
```

Then tell the renderer where it is:

```sh
cd ~/Projects/ExitCost
export EXITCOST_BGM_FILE="$HOME/ExitCostAssets/bed.mp3"
node video/build.js notion-to-outline --render
```

The renderer copies that file into `video/out/.../assets/bgm/` only as ignored
render output and includes it in the composition. It is not committed to either
repository. Replace `notion-to-outline` with another comparison slug if needed.

The owner confirmed commercial use of this track on **2027-01-02**. That
confirmation is recorded in `video/assets/bgm/LICENCE.json`; keep the original
source file with your private project records for audit.

### If you want music in a GitHub-hosted render

CI does not automatically have a file from your computer. You have three choices:

1. **Render locally and upload the MP4** — simplest; no audio needs to enter CI.
2. **Use a private rendering workflow/repository** — the MP3 can live in a
   private repo, but that workflow must be explicitly given checkout access to
   it. The default token in the public repo cannot read your private companion
   repo automatically.
3. **Approve silent renders** — no MP3 is needed in any repository.

Do not put the audio in the public repo. A private repo is one possible CI
storage location, not a requirement for local use.

## C. Publish a short

After the changes are pushed, use **Actions → Render and publish one short**:

1. Enter a comparison slug.
2. Leave **publish** off for a render and dry run.
3. Turn **publish** on only when you want an unlisted upload.

The publish ledger is `data/sources/published-videos.json`. It starts empty. If
you already uploaded anything to the channel, add those video IDs manually; the
upload-only OAuth scope cannot read the channel back to bootstrap it.

Uploads default to unlisted. Nothing in the workflow is scheduled to publish.

## Money and traffic

There is no Vultr earnings API, PayPal ledger, analytics connection, or verified
conversion count in this repository. **Unknown earnings are not zero earnings.**
Check the Vultr dashboard's referrals/billing area and PayPal activity for the
referral codes already recorded in `data/affiliates.json`. The Vultr account
email is not written down in this project; use your own account recovery or
password manager.

The storage data also carries a re-verification flag for Cloudflare R2's 2027
price change. No current comparison uses that option; review it before selecting
it for a future page.

## Routine check-in

Once or twice a week, check the GitHub Actions tab, the private weekly report,
and the Vultr/PayPal dashboards. A green site deploy does not prove that a video
was uploaded or that money was earned.
