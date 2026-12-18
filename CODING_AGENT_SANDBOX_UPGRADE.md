# JARVIS Coding Agent + Script Runner (Free-first)

This upgrade adds a workspace-scoped script runner to the local JARVIS device agent:

- `sandbox_run({language: "javascript"|"python", code})` executes a short trusted test/reproduction script in a dedicated `.jarvis-sandbox` directory.
- 12 KB script limit, 8 second timeout, output capped, temporary script cleanup, JavaScript via Node and Python via isolated (`-I`) interpreter mode.
- Requests are protected by the existing local agent's bearer token and browser-origin/host checks; action approval remains controlled by the existing JARVIS UI workflow.
- Coding agent guidance: inspect project baseline, work incrementally, run tests, review diffs, and report verification.

## Important limitation
This is a convenience runner, **not a hardened sandbox**. It is a subprocess on the host machine and can still access host resources available to that user or potentially use networking. Do not execute untrusted code. For truly untrusted code, use a disposable VM/container with network disabled, resource limits, and a non-privileged account.

## Use
Start the local agent (`npm run agent`), configure its URL and token in JARVIS settings, enable device/coding-agent mode, and approve actions as prompted. Keep the agent bound to localhost and avoid exposing it to the internet.
