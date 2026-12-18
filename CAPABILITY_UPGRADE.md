# JARVIS v8 Capability Integration Upgrade

This patch introduces a shared capability-orchestration instruction layer for the existing JARVIS assistant.

## Included
- New `lib/capabilities.ts` with a capability workflow: understand, analyze, plan, research, build, verify, safety/privacy and delivery.
- `lib/personas.ts` now injects this shared layer into all persona prompts through `buildSystem()`, so it applies across persona modes.
- Existing UI, API routes, provider selection, database integrations and device-control code are not intentionally changed.

## Limits
This is an AI-behavior / prompt-orchestration upgrade. It does not automatically add new external tools, provider access, web-search credentials, execution permissions or guaranteed autonomous capability. Tool access remains limited to the integrations configured in this project.

## Verification
The patch was inspected and integration references checked. A full TypeScript/build verification is pending because dependencies (`node_modules`) are not installed in this environment. Run:
```bash
npm install
npm run build
```

## AI Model Engineering upgrade

The chat route now always includes the shared capability-orchestration guidance. For prompts about AI/ML model creation, training, fine-tuning, distillation, or architecture, it also injects a dedicated AI model-engineering prompt covering task selection, data governance, reproducible training, evaluation gates, deployment, monitoring and honest reporting. This is guidance/orchestration; it does not automatically train or deploy a model, and requires real datasets, compute, credentials and tools for those operations.
