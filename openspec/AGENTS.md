# OpenSpec — Agent Instructions

## Purpose
OpenSpec is the planning and specification layer for this project. Every significant change starts as a proposal, gets reviewed, and only then gets implemented. No code without a spec.

## Structure
```
openspec/
├── AGENTS.md              # This file — how to use OpenSpec
├── proposals/             # New specs / capability proposals
├── specs/                 # Approved, implemented specs (reference)
└── changes/               # Incremental change records
```

## Workflow

### 1. Propose
When a new feature or capability is needed:
- Create a file in `proposals/` named `<kebab-case-name>.md`
- Fill all required sections: Context, Goal, Non-Goals, Technical Approach, API Surface, Acceptance Criteria
- Proposals are inquiries — they wait for approval before any code is written

### 2. Review
- Proposals surface trade-offs explicitly
- Decisions are recorded in the `## Decision Log` section once made
- Rejected proposals are moved to `specs/rejected/` with rationale

### 3. Implement
- Only after approval does implementation begin
- Each implementation PR references the proposal by filename
- Atomic batching target: <100 LOC per logical change

### 4. Archive
- Once implemented and verified, move to `specs/active/`
- Superseded specs move to `specs/archive/`

## Proposal Template

```markdown
# Proposal: <Name>

## Status
DRAFT | APPROVED | IMPLEMENTED | SUPERSEDED

## Context
<Why now? What problem? What's the current state?>

## Goal
<What are we building? What does success look like?>

## Non-Goals
<What are we explicitly NOT doing? Boundaries.>

## Technical Approach
<Architecture, key decisions, trade-offs>

## API Surface
<Public interfaces, types, functions — the contract>

## Acceptance Criteria
- [ ] <Testable condition>
- [ ] <Testable condition>

## Decision Log
| Decision | Rationale | Status |
|----------|-----------|--------|

## Open Questions
<Unresolved items that need input>
```

## Principles (from project axioms)
- **Code is a liability.** Spec first, minimal implementation second.
- **UI = f(state).** State is immutable; editing is state transitions.
- **UI/logic segregation.** The bridge is logic; the editor is UI.
- **95% confidence before touching code.** Proposals exist to reach this.
- **Binary truth.** No "done" without terminal-verified proof.

## Session Budget
- Hard 200k token cap per session
- Proposals are cheap — write them fully, implement across sessions if needed
- Checkpoint green at ~150k; hand off with WIP commit + task list
