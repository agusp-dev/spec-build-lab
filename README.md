# Spec Build Lab

A development harness for **Claude Code and Codex** built on [OpenSpec](https://github.com/Fission-AI/OpenSpec). It records plans, progress, and approvals in Git-tracked files so each agent can pick up where the last session ended.

I built it while developing **Jemolab**, a production management app for a dental lab. I wanted to switch agents without having to explain the same feature twice.

## How it works

1. **Plan.** Claude Code drafts acceptance scenarios and breaks the change into checkpoints. You approve the plan.
2. **Build.** Codex implements and tests one checkpoint at a time, then waits for your approval.
3. **Review.** A fresh Claude Code session checks the implementation against the spec. You decide what to fix and when to merge.

Run `node .sbl/status.mjs` in your project to see what’s next. If the API is finished but still awaiting approval, the next session picks up there before starting the UI.

Hooks help prevent accidental Git writes, dependency changes, and deployments. You keep control of commits and releases.

## Quick start

Requires Git, Bash, Node.js 22.20.0+, npm, Claude Code, and Codex CLI. Agent instructions and approval prompts are in Spanish.

The installer adds OpenSpec to your project and disables OpenSpec telemetry for your user account.

```sh
git clone https://github.com/agusp-dev/spec-build-lab.git
cd spec-build-lab
bash install.sh /path/to/your/git-project
```

In the target project, check both `SessionStart` and `PreToolUse` in `/hooks` and approve them in Codex. The startup message confirms only that the status script ran. If the installer reports a conflict, review the matching `.sbl-new` file before using that agent.

Complete `AGENTS.md` and the starter files in `docs/`, then describe your first change in Claude Code.

## Production releases

The optional `sbl-release` skill prepares a `develop` → `main` pull request. Your project supplies the PR command and a GitHub Action that creates a `vX.Y.Z` tag and release from `CHANGELOG.md` after merge. Under `## Project` → `### Pase a producción` in `AGENTS.md`, document that command, migration commands if applicable, deployment and recovery steps, and expected post-deploy checks.

On `develop`, ask either agent to “prepará el pase a producción”. It checks the remote and local changes before proposing a version. You approve the notes and execute the release. See the [release procedure](skills/sbl-release/SKILL.md) and [migration guide](skills/sbl-migration/SKILL.md).

## Try it without the agents

Run the tests from the Spec Build Lab repository to see how the guard, session state, and installer behave.

```sh
npm test
```

[Design decisions](DESIGN.md) · [Guardrails and limits](harness/.sbl/guard.mjs) · [Changelog](CHANGELOG.md)
