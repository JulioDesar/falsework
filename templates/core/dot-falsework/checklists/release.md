# Release checklist

- [ ] Deploys run from CI and are repeatable.
- [ ] A rollback was rehearsed and its steps are in `docs/runbook.md`.
- [ ] A backup restore was rehearsed, or the system stores no persistent data.
- [ ] A health check endpoint or equivalent exists and is monitored.
- [ ] Errors in production reach an error tracker or alert channel.
- [ ] Logs are structured and searchable.
- [ ] At least one alert notifies a human when the system is down.
- [ ] Production configuration is documented in `docs/runbook.md` without secret values.
