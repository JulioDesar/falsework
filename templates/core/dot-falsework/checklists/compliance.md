# Compliance checklist (regulated profile)

Tick `[x]` only when the item is implemented and documented.
Use `[~] n/a: <reason>` only with the human's agreement. This list does not replace legal advice.

- [ ] The applicable regulations are named in `docs/product.md` (for example LGPD, GDPR, HIPAA, PCI DSS).
- [ ] Every piece of personal data has a documented legal basis and purpose.
- [ ] Users can access, correct, export and delete their personal data.
- [ ] Consent, when it is the legal basis, is recorded with date and version of the terms.
- [ ] Sensitive data is encrypted at rest and in transit.
- [ ] Access to personal data is logged in an audit trail that cannot be edited by the application.
- [ ] Data retention periods are enforced automatically.
- [ ] Third parties that receive personal data are listed with their purpose.
- [ ] An incident response procedure, including notification deadlines, is in `docs/runbook.md`.
- [ ] Payment card data, if any, is handled only by a certified provider and never touches our servers.
