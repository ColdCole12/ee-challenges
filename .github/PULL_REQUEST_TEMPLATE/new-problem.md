## New problem: `problems/<slug>`

<!-- One PR per problem. CI validates the spec and simulates the reference solution. -->

### What it asks

<!-- One or two sentences: what to build and the key target. -->

### Source

<!-- Original, or where it comes from (textbook, paper, real design need). Link it if public. -->

### Why these limits

<!-- How you picked the constraint bounds and the scoring. What trade-off does the score reward? -->

### Loopholes considered

<!-- Ways someone could meet the spec without solving the problem (ideal sources, simulator tricks,
     degenerate values), and how the allowed parts or constraints close them. -->

### Reference solution

<!-- What the baseline does and how far it is from the limits. Paste its measured values if you ran it. -->

### Checklist

- [ ] Folder name equals `slug` in spec.yaml
- [ ] `pnpm validate:problems` passes
- [ ] `pnpm test` passes
- [ ] problem.md says how every measured value is defined, without needing to read the harness
- [ ] Only generic models from `problems/_lib`, no vendor models
- [ ] `origin: starter` problems include `reference/solution.cir`
