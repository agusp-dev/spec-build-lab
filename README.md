# Spec Build Lab

A development harness for **Claude Code and Codex** built on [OpenSpec](https://github.com/Fission-AI/OpenSpec). It keeps acceptance criteria, tasks, and approvals in Markdown so you can switch agents or resume work in a fresh session.

I built Spec Build Lab while developing **Jemolab**, a production management app for a dental lab. I use it there to plan a feature with Claude Code, build it with Codex, and review the result against the original requirements.

[Walk through a two-checkpoint change](examples/add-quantity-validation/README.md) · [Design decisions](DESIGN.md) · [Changelog](CHANGELOG.md)

## How it works

```mermaid
flowchart LR
    A["Claude Code<br/>Scenarios"] -->|You approve| B["Claude Code<br/>Plan"]
    B -->|You approve| C["Codex<br/>Build and test"]
    C -->|Approve and repeat| C
    C -->|All checkpoints approved| D["Claude Code<br/>Review in a new session"]
    D -->|You approve| E["Archive<br/>Update specs"]
```

Each scenario gets an automated test. You approve each checkpoint, choose which review findings to fix, and control commits and releases. For a small edit that leaves behavior unchanged, you can ask Codex to go straight to implementation and tests.

Run `node .sbl/status.mjs` in your project to see where to resume. If the API tests pass but you haven't approved that checkpoint, the next session waits before starting the UI.

When no change is open, the status suggests the next number. Use it in both the change and branch names, for example `007-add-login`. OpenSpec adds the date when archiving. [Keep existing archive names](DESIGN.md#nombres-y-orden-de-cierre) when upgrading.

## Quick start

Requires Git, Bash, Node.js 22.20.0+, npm, Claude Code, and Codex CLI. Agent instructions and approval phrases are in Spanish.

```sh
git clone https://github.com/agusp-dev/spec-build-lab.git
cd spec-build-lab
bash install.sh /path/to/your/git-project
```

The installer adds OpenSpec as a pinned development dependency, creates a private `package.json` if needed, and disables OpenSpec telemetry for your user account.

1. Review any `.sbl-new` conflicts. In the target project, check `SessionStart` and `PreToolUse` in `/hooks` for both agents. Trust the project and approve the hooks in Codex.
2. Fill in the starter documents in `docs/` and the `## Project` section of `AGENTS.md`. Remove `docs/UI.md` if the product has no UI.
3. Describe a change in Claude Code. Review the proposal and scenarios before saying `análisis aprobado`.

## Adapt it to your project

Keep test commands, local procedures, and skill triggers under `## Project`. The installer preserves this section on updates.

### Example for a Python CLI

```markdown
## Project

- Run `python3 -m unittest` from the repository root.
- Test the CLI on a temporary copy of the sample file. Check the output and delete the copy.
```

## Limits

- One open change at a time. Approvals are recorded in editable files and depend on agents following the instructions.
- [Hooks](harness/.sbl/guard.mjs) block known risky operations such as Git writes, dependency installs, and deployments. They cannot guarantee isolation. The startup message only confirms the status script ran.
- The guard checks explicit commands and scripts in `concurrently` (`conc`), `npm-run-all`, `run-p`, `run-s`, and `nodemon --exec` (`-x`). See [supported patterns and limits](DESIGN.md#4-límites-de-los-agentes) before delegating other runners or dynamically generated tasks.
- Your project owns migrations and production procedures.

Run `npm test` in this repository to check the harness itself.

## Upgrading from 0.2.x

Rerun the installer. Existing `sbl-migration` and `sbl-release` files, including local edits and helper scripts, stay in place under your project's control. A direct upgrade from 0.2.0 retains the old procedures without the 0.2.1 fixes. Check both `.agents/skills/` and `.claude/skills/`.

To keep the triggers, add the relevant lines under `## Project`.

```markdown
- For data model changes, use sbl-migration during planning and implementation.
  Review the migration guide and check it against the schema.
- When I say “prepará el pase a producción”, use sbl-release.
```

Test scripts now receive the same guard checks as other scripts. See the [upgrade notes](CHANGELOG.md) for details.
