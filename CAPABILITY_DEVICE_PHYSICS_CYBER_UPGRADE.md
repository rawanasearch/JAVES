# JARVIS V8 — Device, Physics & Cybersecurity Capability Upgrade

Added three conditional capability guidance modules and wired them into the chat system prompt:
- `lib/device-control.ts`: authorization-first device automation, permission handling, confirmations, safety interlocks, fail-safe defaults.
- `lib/physics.ts`: broad physics/science support, dimensional checks, simulation validation and risk-aware experiment guidance.
- `lib/cybersecurity.ts`: comprehensive defensive cybersecurity and authorized-lab learning with scope, remediation and safe boundaries.
- `app/api/chat/route.ts`: detects relevant task keywords and attaches the applicable module to the system prompt.

These are prompt-level capability integrations, not newly implemented device drivers or a guarantee of direct control. Actual control requires compatible tools, device permissions, integrations and explicit approval. Hardware access, live testing and full build verification have not been performed.
