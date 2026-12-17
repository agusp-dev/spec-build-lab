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

The installer adds OpenSpec to your project and disables OpenSpec telemetry for your user account. It creates a private `package.json` if needed. Your application can use a different language and test runner.

```sh
git clone https://github.com/agusp-dev/spec-build-lab.git
cd spec-build-lab
bash install.sh /path/to/your/git-project
```

In the target project, check both `SessionStart` and `PreToolUse` in `/hooks` and approve them in Codex. The startup message confirms only that the status script ran. If the installer reports a conflict, review the matching `.sbl-new` file before using that agent.

Complete `AGENTS.md` and the starter files in `docs/`, then describe your first change in Claude Code.

## Project commands and skills

Use the existing `## Project` section in `AGENTS.md` to tell both agents how to test your product. Here’s an example for a Python CLI.

```markdown
## Project

- Run `python3 -m unittest` from the repository root.
- For a functional check, run the CLI on a temporary copy of the sample file.
  Check the output and remove the copy after the test.
```

If no test command is specified, agents use `npm test` only in npm projects with a working test script. Otherwise they ask. You can delete `docs/UI.md` if the product has no UI.

### Upgrading from 0.2.x

Run the installer again. It keeps existing `sbl-migration` and `sbl-release` files in place, including local changes and helper scripts. Your project now maintains them. Fresh installs include only `sbl-review` alongside OpenSpec’s skills.

To keep using the old procedures, add the applicable triggers under `## Project`, outside the managed block. Check both `.agents/skills/` and `.claude/skills/`. A direct upgrade from 0.2.0 preserves that version’s procedures without the 0.2.1 fixes.

```markdown
- For data model changes, use sbl-migration during planning and implementation.
  Review the migration guide and check it against the schema.
- When I say “prepará el pase a producción”, use sbl-release.
```

Test scripts now receive the same guard checks as other scripts. A test command in `AGENTS.md` does not authorize a blocked operation. See the [upgrade notes](CHANGELOG.md) for details.

## Try it without the agents

Run the tests from the Spec Build Lab repository to see how the guard, session state, and installer behave.

```sh
npm test
```

[Design decisions](DESIGN.md) · [Guardrails and limits](harness/.sbl/guard.mjs) · [Changelog](CHANGELOG.md)
