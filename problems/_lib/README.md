# Shared models

Model files that problems list under `library:` in spec.yaml. The grader includes them ahead of the submitted DUT, so both the DUT and the harness can use their `.model` and `.subckt` definitions.

- One file per model family, named `<name>.lib` in kebab-case.
- Generic models only, written for this project. Don't copy vendor models: their licenses usually forbid redistribution.
- Changing a model changes grading for every problem that uses it, so bump those problems' `version` in the same pull request.
