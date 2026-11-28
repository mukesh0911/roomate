# Reproduce the local audit probes

Run from the repository root with installed project dependencies, Firebase CLI, Java and Playwright Chromium. Start `npm run dev:preview` first. This uses temporary `demo-nestmate-workflows` services on Auth 19080, Firestore 18180, Storage 19180, callables 19501 and UI 3001. Never point these probes at production. The scripts use fixed demo/loopback boundaries, not production credentials or data.

```powershell
New-Item -ItemType Directory -Force .artifacts/production-readiness-v2
node docs/production-readiness-v2/probes/security-probes.cjs
node docs/production-readiness-v2/probes/logic-probes.cjs
node docs/production-readiness-v2/probes/ui-probes.cjs
node docs/production-readiness-v2/probes/browser-audit.cjs
```

Security probes create synthetic audit users/listing/admin/support records and a public object under the demo project, record ALLOWED/DENIED outcomes and clean their own fixtures. Logic probes call the real shared engine and listing handler with synthetic demo sources, then clean their own records. UI probes sign into temporary preview accounts, navigate, use a no-side-effect Save trial and inject a stats read outage; they do not save profiles or send messages/requests. Browser audit captures eleven widths and primary dialogs. They require the known demo password in the preview script; no production credential is used.

These are audit repros, not passing security regression assertions: ALLOWED for a forbidden operation is the finding. Future remediation must add denial assertions to the normal test suite. A fixed implementation changes expected probe observations. Do not compare new results to old source evidence without recording its new source fingerprint. Default screen samples do not verify physical devices, every control, performance or live delivery.
