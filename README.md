# Learnspace OS

`learnspace-os` is a local TUI/CLI prototype for running a mastery-oriented self-study system.

It is designed around a few principles:

- learn through a knowledge graph, not a flat checklist
- use retrieval, spacing, and interleaving instead of binge-reading
- gate new topics on foundations
- treat AI as a coach and curriculum mechanic, not an answer vending machine

## What this prototype does

- ships with starter learning modules:
  - Mathematics: foundations, precalculus, calculus, linear algebra, proof/probability
  - Computer Science: core CS, programming languages, systems/networking, data/distributed systems
- stores learner progress locally in `state/learner.json`
- opens an interactive topic board by default
- opens a domain/module browser so you can enroll in multiple modules
- shows topic status with ready, locked, in-progress, due-review, and mastered states
- includes checkable practice problems with immediate feedback
- includes Leo, a tutor panel designed for hints, checks, explanations, and resource guidance
- includes short domain assessments that recommend a starting module
- generates daily study plans with:
  - due reviews
  - newly unlocked topics
  - reinforcement tasks for shaky topics
- supports learn mode where you self-score recall from `0` to `4`
- updates mastery and next review dates after each task

## Quick start

```bash
cd learnspace-os
npm start
```

The default command opens the interactive app. From there:

- `↑/↓`: move through topics
- `Enter`: learn the selected topic
- `P`: practice checkable problems
- `D`: open the daily plan
- `M`: open all modules across domains
- `A`: run a short assessment for the selected domain
- `L`: focus Leo
- `/`: open commands such as `/login` and `/help`
- `Q`: quit

If no learner state exists, the app first asks which module to enroll in. If learner state exists, it starts in the module browser so Mathematics and Computer Science are both visible.

## Included Modules

- `math-foundations`: academy-style micro-foundations across algebra, proof, calculus, linear algebra, and probability
- `math-precalculus-fluency`: functions, transformations, exponentials, logs, and trig
- `math-calculus-core`: limits, derivative applications, and integration
- `math-linear-algebra-core`: subspaces, transformations, eigenvectors, and diagonalization
- `math-proof-probability`: proof methods, counting, random variables, and expectation
- `teach-yourself-cs-core`: compact core path based on Teach Yourself Computer Science
- `cs-programming-languages`: interpreters, parsing, scope, bytecode, and runtime systems
- `cs-systems-networking`: OS concepts, concurrency, memory, and networking
- `cs-data-distributed-systems`: databases, transactions, replication, and consensus

## Power Commands

You can still use direct commands for automation or debugging:

```bash
npm start -- list-packs
npm start -- init math-foundations --goal=50
npm start -- status
npm start -- plan
npm start -- complete algebraic-manipulation 3
```

Score meaning:

- `0`: failed recall, need heavy support
- `1`: mostly missed
- `2`: partial success
- `3`: correct with effort
- `4`: correct and fluent

## Commands

- `list-packs`
- `install-module <file-or-url>`
- `validate-module <file-or-url>`
- `init <pack-id> [--goal=minutes]`
- `status`
- `plan`
- `session`
- `complete <topic-id> <0-4>`

## Why CLI first

The hard problem is both learning mechanics and daily friction. The CLI now gives a smoother loop while keeping the engine inspectable:

- topic graph
- mastery model
- review scheduling
- session structure
- checkable problem attempts
- curriculum curation

Once those are sound, a web app or desktop app can sit on top of the same engine.

## AI Login Direction

Leo is present in the TUI now. Without configuration, Leo runs in local mentor mode using the current topic, problem hints, and curated module resources. The `/login` command is reserved for AI setup, but this prototype does not pretend a ChatGPT Plus subscription can be used as a local API credential. OpenAI's official help page says ChatGPT Plus is for enhanced access to the ChatGPT web app and that API usage is separate. The OpenAI API docs use API keys for API authentication.

The practical path is:

- support `OPENAI_API_KEY` for generated hints, Socratic tutoring, pack generation, and grading
- keep AI behavior constrained to tutoring and feedback instead of answer dumping
- add an experimental ChatGPT OAuth provider only after validating the legal, technical, and maintenance constraints for open-source distribution

Sources:

- https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus
- https://platform.openai.com/docs/api-reference

## Extending Modules

Modules are JSON files in `data/packs`. The format is documented in [module-authoring.md](/Users/duttakapil/Learnspace/learnspace-os/docs/module-authoring.md).

Install a third-party module:

```bash
npm start -- validate-module ./some-module.json
npm start -- install-module ./some-module.json
```

HTTP(S) URLs are also supported by the same commands when network access is available.

## Product direction

See [docs/product-vision.md](/Users/duttakapil/Learnspace/learnspace-os/docs/product-vision.md).
