# Releasing

Falsework is published to npm as the package named in `package.json` (`@falsework/cli`).
Releases run from GitHub Actions with npm trusted publishing: no npm token is stored anywhere.

## One-time setup

1. **npm account** with two-factor authentication enabled.
2. **Scope.** To publish `@falsework/cli`, create the free organization `falsework` on npmjs.com.
   If the name is taken, rename the package once: `npm pkg set name=falsework-cli`. Every command, hook and config reads the name from `package.json`.
3. **Repository.** Push this repository to GitHub, then point `package.json` at it:

   ```bash
   npm pkg set repository.type=git repository.url=git+https://github.com/<user>/falsework.git
   npm pkg set homepage=https://github.com/<user>/falsework#readme bugs.url=https://github.com/<user>/falsework/issues
   ```

   Provenance checks that this URL matches the repository that publishes.

4. **First publish, from your machine.** npm only lets you configure trusted publishing for a package that already exists:

   ```bash
   npm login
   npm publish
   ```

   `prepublishOnly` runs typecheck, lint, tests and build first.

5. **Trusted publisher.** On npmjs.com, open the package → Settings → Trusted publishing → GitHub Actions, and enter the GitHub user or organization, the repository name and the workflow file `release.yml`.
   Then, under Publishing access, require two-factor authentication and disallow tokens.

## Every release

```bash
npm version patch   # bug fixes: 0.6.1 → 0.6.2
npm version minor   # new features or breaking changes while on 0.x: 0.6.1 → 0.7.0
git push --follow-tags
```

`npm version` updates `package.json`, commits and tags `vX.Y.Z`. The tag starts `.github/workflows/release.yml`, which checks that the tag matches `package.json`, runs every check and publishes.

Add a `CHANGELOG.md` entry before running `npm version`.

## Prereleases for testers

```bash
npm version prerelease --preid beta   # 0.7.0-beta.0
git push --follow-tags
```

Prereleases are published under the `next` tag, so `npx @falsework/cli@latest` keeps the stable version and testers opt in with `npx @falsework/cli@next`.

## If a release is broken

```bash
npm deprecate @falsework/cli@0.7.0 "Broken release, use 0.7.1"
```

Then publish a fixed version. Avoid `npm unpublish`: projects pin the exact version in their hooks and MCP configs.
