# Module Authoring

Learnspace OS modules are portable JSON files. A module can be published by dropping it into `data/packs` or, later, by pulling it from a registry.

## Shape

Each module has:

- `id`: stable module id, such as `math-calculus-core`
- `title`: display title
- `description`: one-sentence learner-facing summary
- `domainId`: stable domain id, such as `math` or `computer-science`
- `domainTitle`: display domain name
- `level`: foundations, intermediate, advanced, or a domain-specific level
- `order`: sort order inside a domain
- `sourceModel`: what the module is derived from or inspired by
- `defaultGoalMinutes`: suggested daily session length
- `subjects`: groups of topics

Each topic has:

- `id`
- `title`
- `summary`
- `durationMinutes`
- `difficulty`
- `prerequisites`
- `retrievalPrompts`
- `exercisePrompt`
- `problems`
- `resources`

Problems can use validators:

- `number`: numeric equality with optional tolerance
- `exact`: normalized exact-answer set
- `keywords`: required keywords or phrases
- `regex`: custom regular expression
- `self`: prompt-only, learner or AI graded later

## Publishing Direction

The open-source path should support:

- local module folders
- Git module sources
- a module registry file
- semantic module versions
- signed or checksummed module manifests
- module reviews for quality and pedagogy

## Pedagogy Standard

A good module should:

- decompose the domain into small knowledge points
- include prerequisites so the graph can gate progress
- include retrieval prompts before exposition
- include checkable problems where possible
- include harder open-ended tasks where automatic grading would be shallow
- attach high-quality public resources
- avoid answer dumping and encourage effortful recall

For math modules, use academy-style mastery structure inspired by Math Academy's public pedagogy, but do not copy proprietary Math Academy content. Prefer open resources such as OpenStax, MIT OCW, and other freely available high-quality sources.

For computer science modules, Teach Yourself Computer Science is the default curriculum map. Modules should preserve its curation standard: fewer, stronger resources over a large undifferentiated list.
