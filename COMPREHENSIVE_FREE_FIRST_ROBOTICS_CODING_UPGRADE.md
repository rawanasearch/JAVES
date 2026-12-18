# JARVIS V8 — Comprehensive Free-First Coding & Robotics Upgrade

This package builds on the uploaded JARVIS V8 Device/Physics/Cyber upgrade.

Added guidance modules:
- `lib/robotics.ts`: robotics systems, ROS 2 concepts, simulation-first and safe hardware testing.
- `lib/advanced-coding.ts`: compatible project edits, tests, sandboxing and verification.
- `lib/engineering.ts`: interdisciplinary engineering reasoning and verification.
- `lib/free-first.ts`: local-first open-source and offline limitations.

The chat route now always attaches coding, systems engineering and free/local-first guidance, and attaches robotics guidance for relevant requests.

## Free local model
Install Ollama from https://ollama.com, then in a terminal:
```bash
ollama pull qwen2.5:7b
ollama serve
```
Model choice should be based on available RAM/VRAM; smaller models may be needed on modest hardware. The app already has an Ollama provider in its configuration.

## Limits and verification
This is primarily a guidance/prompt-routing enhancement, not a fully implemented autonomous coding sandbox, physics simulator, robot driver, or hardware controller. No project build, real inference, robotics hardware, or security tests were run here. Never use it to control hardware without authorization, safeguards, and simulation/bench testing first.
