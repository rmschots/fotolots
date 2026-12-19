# Fotolots

Website for [fotolots.be](https://fotolots.be): an Angular 22 app on Firebase. Page content lives in Firestore, images in
Cloud Storage, and the `/admin` page (Google sign-in) edits both.

## Requirements

- Node.js `^22.22.3` or `^24.15.0` (CI uses Node 24)
- pnpm, via Corepack: run `corepack enable pnpm` once. The version is pinned in the `packageManager` field of
  `package.json`, so Corepack and CI use the same one.

## Development

```sh
pnpm install
pnpm start        # dev server on http://localhost:4200/
pnpm run build    # production build in dist/fotolots/browser
pnpm test         # unit tests (Vitest)
```

There are no tests yet, so `pnpm test` reports "No tests found" until the first `*.spec.ts` file is added.

The dev server talks to the real Firebase project, so changes made on `/admin` locally go to the live site.

### pnpm policies

`pnpm-workspace.yaml` holds the pnpm settings:

- Dependencies can't run install scripts unless `allowBuilds` lists them with `true`. When a new dependency has one,
  `pnpm install` fails until you add it there (or run `pnpm approve-builds`).
- pnpm won't install a package version that's less than a day old. If a fresh lockfile entry is rejected, wait a day or
  re-resolve with `pnpm clean --lockfile && pnpm install`.

## Deployment

Pushing to `master` runs `.github/workflows/firebase-hosting-merge.yml`, which:

- builds the app and deploys it to Firebase Hosting
- deploys `firestore.rules` and `storage.rules`

Pull requests get a build, plus a preview channel when they come from this repository (not from forks or Dependabot,
which can't read the Firebase secret).

CI signs in with the `FIREBASE_SERVICE_ACCOUNT_FOTOLOTS` secret, a service account with Firebase Hosting Admin and
Firebase Rules Admin.

## Security rules

- **Firestore:** anyone can read; only the admin UIDs listed in `firestore.rules` can create or update documents.
- **Storage:** anyone can download a file by its URL; only the admins can list, upload or delete files. Listing stays
  admin-only so the full-resolution originals can't be found by browsing the bucket.

To add an admin, add their Firebase Auth UID to both rules files.

`firebase.json` names the storage bucket (`fotolots.appspot.com`) explicitly so the rules deploy doesn't need permission
to look up the default bucket.

## Dependency updates

Dependabot (`.github/dependabot.yml`) opens weekly pull requests for npm packages and GitHub Actions, for releases at
least 7 days old. Security updates arrive as soon as they're published.

Some updates are left out on purpose and need to be done by hand:

- **Angular majors:** run `pnpm exec ng update @angular/core@<n> @angular/cli@<n> @angular/material@<n> @angular/cdk@<n>`
  one major version at a time, so the code migrations run. Then update `@angular/fire` and `firebase` to versions that
  support that Angular major.
- **TypeScript and zone.js minors:** Angular accepts only specific ranges; update them together with Angular.
- **lightgallery 3:** it drops the `lightgallery/angular` wrapper used by the portfolio page.

## Notes

- **Bundle size:** the initial bundle has a 500 kB budget. Auth and Storage are provided only in the lazy admin module,
  and Firestore is used through the Firebase SDK directly (`src/app/shared/firestore.ts`) rather than
  `@angular/fire/firestore`, whose import would pull the Auth SDK into every page.
- **lightgallery styles:** they're built as a separate `lightgallery.css` (see `angular.json`) that the portfolio page
  loads when it opens, instead of being part of the global stylesheet.
- **Caching:** `firebase.json` serves every page with `Cache-Control: no-cache`, so a deploy shows up on the next visit
  and a cached `index.html` never points at chunks the deploy removed. The JS and CSS files with a hash in their name
  are cached for a year.
- **Icons:** `index.html` loads the Material Symbols font with only the icons the site uses. A new `<mat-icon>` shows
  its name as text until that name is added to the `icon_names` list there (in alphabetical order).
