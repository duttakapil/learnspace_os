# Product Vision

## Thesis

This should become a personal learning operating system for deep, long-horizon study across multiple domains.

The core job is not "answer my question."

The core job is:

- place me accurately
- keep me near my knowledge frontier
- force active recall and honest feedback
- revisit material at the right times
- unlock new topics only when the substrate is strong enough
- preserve momentum over months and years

That implies a different shape than a general chatbot or a static note-taking app.

## Product shape

The right first shape is:

1. A domain and module registry
2. A curriculum graph per module
3. A learner model per enrollment
4. A scheduler
5. A session runner
6. A checkable practice layer
7. A resource layer
8. Leo, an optional AI coach

In other words: a local learning engine first, richer tutoring surfaces later.

## Principles Behind The MVP

### 1. Retrieval before rereading

The system should ask for recall, explanation, derivation, or problem-solving before showing support. That makes the session diagnostic and generative, not passive.

### 2. Spaced review is part of the curriculum, not an add-on

Topics should come back when memory is at risk, instead of being "finished forever."

### 3. Interleaving beats blocked comfort

The daily plan should mix topics or subjects where possible so the learner has to discriminate methods and not just repeat a template.

### 4. Worked examples first, then active production

New material should be scaffolded tightly, then pushed quickly into problem solving, explanation, and transfer.

### 5. Foundations gate progress

The graph matters. New work should unlock from mastery of prerequisites, not from page count.

### 6. AI should be a coach, editor, planner, and transformer

AI is useful for:

- generating retrieval prompts
- adapting problem difficulty
- reformatting source material into drills, checklists, and study guides
- asking Socratic follow-ups
- helping diagnose where the gap really is

AI is less useful when it simply answers too early and removes desirable difficulty.

## MVP Loop

1. Pick or enroll in a module
2. Set a realistic daily time budget
3. Generate a daily plan
4. Attempt retrieval/problem solving
5. Self-score honestly
6. Update mastery and schedule future reviews
7. Unlock the next ready topics

The UX should start with domains and modules, not commands. A learner should see Mathematics and Computer Science, enroll in modules, run an assessment, and then work through topic paths with practice and Leo guidance.

## Why this is close to Math Academy's strengths

Math Academy publicly describes a mastery-based system built around:

- adaptive placement
- a knowledge graph
- spaced repetition
- interleaving
- worked examples
- small knowledge-point scaffolding

That is the right template to borrow at the system level, even if the first version here is far simpler.

## Why Teach Yourself CS fits

Teach Yourself CS is strong because it does not drown the learner in endless options. It defines a coherent foundation-first path through core subjects and recommends a small number of serious resources. This product should adopt the same curation standard across subjects.

## Architecture

### Curriculum graph

Each module contains:

- domain metadata
- subjects
- topics
- prerequisites
- retrieval prompts
- exercise prompts
- checkable problems
- vetted resources
- expected study duration

### Learner model

For each topic, track:

- mastery
- exposure count
- last score
- last studied time
- next review time
- correct streak
- problem attempts

### Scheduler

The scheduler should prioritize:

1. overdue reviews
2. newly unlocked topics
3. shaky topics that need reinforcement
4. subject mixing when possible

### Session runner

A session should:

- present a concrete task
- force paper-and-brain work first
- hide answers by default
- ask for a self-rating
- log what happened

### Practice layer

The CLI should feel closer to `nodeschool` and `git-it` than to a pile of commands:

- topic list with visible completion state
- small checkable problems
- immediate submission feedback
- harder constructed-response prompts when automatic grading would be misleading
- deliberate progression from small drills to larger uncomfortable problems

### AI layer, later

Leo should be present as a persistent tutor surface. The next networked layer should add:

- curriculum module generation from a goal
- resource extraction and ranking
- diagnostic questioning
- hint-only tutoring
- progress reflection and weekly replanning

The AI layer should use supported OpenAI API authentication. A ChatGPT Plus account improves access inside ChatGPT, but it is not a local API credential for third-party CLI tools. If a supported OAuth flow becomes available for this use case, `/login` can adopt it; until then, the honest implementation is API-key based.

### Module ecosystem

The project should become open-source and module-extensible:

- modules are portable JSON packs
- users enroll into modules
- third parties can publish modules
- registries can index quality-reviewed modules
- module manifests should eventually support versions, checksums, and source URLs

### Assessment

Each domain should support a short placement assessment:

- 5 to 10 questions
- broad coverage rather than exhaustive testing
- immediate recommendation of starting module level
- Leo-led feedback that guides without humiliating or overexplaining
- future AI grading for constructed responses

## Recommended next milestones

1. Add a real diagnostic mode
2. Add a networked Leo provider with strict tutor prompts
3. Support module registries and Git-pulled modules
4. Add source ingestion and note extraction
5. Add a lightweight web UI on top of the same engine
6. Add weekly review reports and long-range roadmap adjustment

## Evidence and source anchors

- Math Academy: https://www.mathacademy.com/how-it-works
- Math Academy AI / knowledge graph / task selection: https://www.mathacademy.com/how-our-ai-works
- The Learning Scientists on retrieval practice: https://www.learningscientists.org/retrieval-practice
- The Learning Scientists on spaced practice: https://www.learningscientists.org/learning-scientists-podcast/2017/10/4/episode-4-spaced-practice
- The Learning Scientists on interleaving: https://www.learningscientists.org/blog/2017/7/13-1
- Teach Yourself Computer Science: https://teachyourselfcs.com/
- OpenAI API reference: https://platform.openai.com/docs/api-reference
- ChatGPT Plus help: https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus
