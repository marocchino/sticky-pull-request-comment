---
name: release
description: Bump the version, tag, and publish a release of this GitHub Action, then update the floating major branch (e.g. v4). Use when asked to bump the version, cut a release, or tag a release.
---

# Release

## 1. Decide the version

- Check the current version (`package.json`) and latest tag (`git tag --sort=-v:refname | head -3`).
- Patch for fixes/deps, minor for features, major for breaking changes. Ask the user if unclear.

## 2. Prepare

- Work from up-to-date `main`; the working tree must be clean.
- `npm ci && npm run package`. `dist/` is committed; if it changed, commit it separately first (`📦️ Build`).
- For a major bump, update `@vN` references in `README.md`.

## 3. Release commit and tag

```sh
npm version X.Y.Z --no-git-tag-version
git add package.json package-lock.json README.md
git commit -m "chore: Release vX.Y.Z"
git tag vX.Y.Z
git push origin HEAD:main
git push origin vX.Y.Z
```

## 4. GitHub release

```sh
gh release create vX.Y.Z --generate-notes --title vX.Y.Z
```

## 5. Update the major branch

Fast-forward the floating `vN` branch (e.g. `v4`) to the release commit:

```sh
git push origin vX.Y.Z^{commit}:refs/heads/vN
```

For a new major, this creates the branch.
