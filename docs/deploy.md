# How the page is served

Cloudflare Pages builds the page from `main` and serves it at dwg.powerami.org.

`functions/_middleware.ts` runs before every file. It lets in people who are signed in to the PowerAMI library
and sends everyone else to the library's sign-in, which sends them back afterwards. It sees only the address of
the file that is asked for, never a drawing, and it stores nothing.

- **Secret:** `PA_SESSION_SECRET`, set in the Cloudflare project as an encrypted value for production. It must be
  the same as the library's. Never put it in this repo or in GitHub. Without it the page answers 503.
- **When Cloudflare's daily limit is reached:** set the project to *fail closed* (Settings, Runtime). Otherwise
  Cloudflare skips the sign-in check and serves the files.
- **Other addresses:** previews and `pages.dev` only point to dwg.powerami.org.

Anyone can run their own copy of this page. The sign-in protects only ours.

## Making a release

1. Change the version in `package.json` with `npm version <version> --no-git-tag-version`, and merge it.
2. On GitHub, open Actions, Release, and choose *Run workflow* on `main`. It tags that version, makes the release and
   attaches the exact LibreDWG source. The page's LibreDWG source link opens that release, so do this right away.
