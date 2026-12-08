# Security checklist

Tick `[x]` only when the item is implemented and you can point to the code, test or configuration that proves it.
Use `[~] n/a: <reason>` only with the human's agreement.

## Secrets and configuration

- [ ] No secrets in the repository or its history (secret scanning runs in CI).
- [ ] Every environment variable is validated at startup; the app refuses to start with invalid config.
- [ ] Production secrets live in the hosting platform or a secret manager, not in files.

## Authentication

- [ ] Authentication uses the framework's or a provider's established mechanism, not custom code.
- [ ] Passwords, if stored, are hashed with a slow algorithm (argon2, bcrypt, scrypt).
- [ ] Sessions or tokens expire, and logout invalidates them.
- [ ] Login and password reset are rate-limited.

## Authorization

- [ ] Every endpoint or action checks permissions on the server, not only in the UI.
- [ ] Users cannot read or change other users' data by changing an id (tested).

## Input and output

- [ ] All external input is validated against a schema at the boundary.
- [ ] Database access uses parameterized queries or an ORM; no string-built SQL.
- [ ] Output rendered in HTML is escaped by default.
- [ ] File uploads, if any, check type and size and are stored outside the web root.

## Transport and headers

- [ ] HTTPS everywhere outside local development.
- [ ] Security headers are set (CSP, HSTS, X-Content-Type-Options, frame protection).
- [ ] CORS allows only known origins.

## Errors and logs

- [ ] Errors shown to users contain no stack traces, SQL or internal ids.
- [ ] Logs contain no passwords, tokens or unnecessary personal data.

## Dependencies

- [ ] Dependency vulnerability scanning runs in CI or is scheduled.
- [ ] The lockfile is committed and CI installs from it.

## Data

- [ ] Personal data listed in `docs/product.md` has a defined retention period.
- [ ] Backups exist for persistent data, or the system stores none.
