# OfferBloom 3.0 architecture

[Overview](../README.md) · [Design decisions](design-history.md) · [Operating guide](workbench.md)

## Where decisions live

The browser owns the working record. Ordinary JavaScript determines urgency, eligibility for a workflow, applicable holds and the next step. A model can suggest positioning or write a draft. A user decides whether the result is suitable and whether an external action should happen.

```mermaid
flowchart TD
    A["Listings and manual entries"] --> B["Local workspace in IndexedDB"]
    C["Mail actions and calendar dates"] --> B
    D["Resumes, stories and verified facts"] --> B
    B --> E["Local queue and daily planner"]
    B --> F["Local passage retrieval"]
    E --> G["User selects a goal"]
    F --> H["Controller checks state and scope"]
    G --> H
    H --> I{"Next step"}
    I -->|Reuse| J["Saved result"]
    I -->|Generate| K["One specialist task via Codex"]
    K --> L["Validate output and save the step"]
    J --> M["Recheck current job and plan"]
    L --> M
    M --> H
    I -->|Pause or finish| N["Personal review"]
    N --> O["User verifies the external outcome"]
    O --> P["Record a receipt or submitted snapshot"]
    P --> B
```

The graph describes application preparation. Platform actions have separate controls. The Today preview needs only the local portion of the graph.

## One job, several kinds of evidence

| Record | Meaning | Rule that protects it |
| --- | --- | --- |
| Job and related listings | A role, its original source and possible destination | Similar names invite review. Confirmed same-job links can collapse duplicates in a queue. |
| Mail action | A dated obligation or event from a message | An assessment, a reply and an interview can coexist. Completing one leaves the others open. |
| Resume and role copy | Editable working text and original attachments | A new generated version preserves the earlier draft. |
| Application package | Files, responses, checks and personal review | Approval belongs to the reviewed contents and risks. Relevant edits require review again. |
| Submission snapshot | The material the user recorded as sent | Practice for a submitted job uses the recorded resume when readable. Missing evidence leaves that input out. |
| Preferences and lessons | Ranking signals, wording choices or practice guidance | A preference cannot establish a personal accomplishment. |

[Model and validation](../src/model.js) · [Job lifecycle](../src/lifecycle.js) · [Job grouping](../src/jobGroups.js) · [Mail actions](../src/mail.js) · [Review rules](../src/reviewGate.js)

## A daily recommendation, traced

Consider a role with an entry sheet and a timed assessment in the same message. Both are due at 18:00 six days from now.

1. The [agenda](../src/mail.js) represents the actions independently. A time that still needs confirmation should be checked against the original notice.
2. The [preparation planner](../src/advance.js) can group work sharing the same notice, job and time. At six days out, the seven-day draft milestone has arrived. The five-day verification step follows. The next suggested action depends on what has already been checked.
3. [Planning rules](../src/planRules.js) and the [daily plan](../src/dayPlan.js) account for urgency, scope, workload and available time. An assessment with an unknown duration still needs verification. A short preparation slot cannot guarantee enough uninterrupted time for the actual test.
4. Daily checkmarks, saved milestones, completed mail actions and an application receipt carry different meanings. A user can finish a draft while the original deadline remains open.

A record-specific policy takes priority over a confirmed cohort, followed by employer and role, then employer alone. A global resume hold still applies. A pause keeps the date visible while blocking review. The short list is deliberately incomplete. Inspect the agenda for the rest.

## The controller and the six roles

[Routing](../src/conductor.js) chooses a plan. [Execution](../src/pipeline.js) checks the current workspace between steps. [Task definitions](../src/agents.js) map each task to one owner, allowed fields and required response keys. These roles share one bridge, run sequentially and do not require separate accounts or continuously running processes.

| Full workflow | Owner | Input or handoff | Output |
| --- | --- | --- | --- |
| 1 · `brief` | Discovery | Company, role and posting | Requirements and uncertainties |
| 2 · `fit` | Matching | Posting, brief and selected profile | Decision, evidence and possible gaps |
| 3 · `research` | Company research | Company and role only | Public report with source links |
| 4 · `strategy` | Matching | Fit evidence, gaps and research | A positioning strategy |
| 5 · `prepare` | Resume tailoring | Selected evidence, strategy, language and writing preferences | A new resume draft for review |
| 6 · `apply` | Application management | Posting, current resume and relevant company context | Checklist and motivation letter |
| 7 · `practice` | Interview coaching | Posting, appropriate resume and optional lessons | Preparation notes and an opening question |

The internal name `apply` means **prepare application text**. It has no submission capability. The same role also handles individual form questions. The coach can follow up on answers. Extra tasks such as an audit sit outside the seven-stage path.

### How work stops or resumes

- A missing posting, closed role, potential duplicate, receipt, deadline or fit concern can limit the plan. Automatic mode can end after assessment. A confirmed submission can route to practice. A resume-only goal can skip public research.
- Completed stages are saved separately. Matching inputs can reuse earlier results. Sourced research for the same company and role can be reused for seven days. A changed input can require a fresh result. The controller checks state before saving against an obsolete record.
- Deep mode adds an evidence review with a bounded revision path. A failed or cancelled run can leave useful work in place. [Request accounting](../src/taskMeter.js) tracks attempts and reuse locally. It cannot report provider billing or account balances.
- [Dispatch and result checks](../src/agentWork.js) reject missing required fields and unsourced research. An invalid resume reference can pause progression. A user still needs to read the source and decide whether the interpretation is justified.

## What “local RAG” means here

[Career memory](../src/knowledge.js) ranks text passages on the device. It uses word overlap, Chinese and Japanese character pairs, a small multilingual vocabulary and weighting for distinctive terms and headings. It removes duplicate excerpts and limits repeated results from a document. The selected base resume and configured evidence can accompany retrieved passages.

For example, a fictional source `S1` might say “Built a Python script to reconcile two exports.” A draft can cite that passage for the reconciliation work. The quote alone supplies no evidence for “reduced processing time by 40%.” Reference checks establish a link to text. They cannot validate the metric, authorship or real-world outcome.

Lexical retrieval is inspectable and works without an embedding service. It can miss paraphrases or rank similar vocabulary above the most relevant experience. Inspect the context before generation. [Writing policy](../src/writing.js) allows language-specific selection. [Revision impact](../src/resumeImpact.js) uses same-language comparisons and literal matches, which can miss rewritten references.

## Trust boundaries and recovery

| Boundary | Data and behavior |
| --- | --- |
| Browser | [Dexie storage](../src/storage.js) uses IndexedDB database `offerflow`. Local preferences can also live in browser storage. The same origin and profile matter. In-browser history shares the risk of losing the browser profile. |
| Local server | [Vite configuration](../vite.config.js) registers optional bridges for development. Keep the host on loopback. Private development settings and documents must stay out of published builds and Git. |
| Model service | [The Codex bridge](../journeyAI.js) uses an ephemeral read-only CLI invocation with a response schema. Shell execution, apps and plugins are disabled for this invocation. Only the research specialist enables web search. Other tasks can still transmit supplied text to the model provider. |
| External sites | [Chrome extension](../extension/manifest.json) operates through the user's browser session. Capture and explicit account actions have different consequences. Verify the live site after an interruption before retrying. |
| Separate planner | [Career reader](../bloomBridge.js) reads a local Life in Bloom export. It has no task write-back path. A stale export can give a stale view. |

Data is local by default and unencrypted by the application. Preserve a separate full JSON backup before changing origins or restoring data. Keep original documents, mail exports and backups out of version control. The public package name changed to `offerbloom`. The IndexedDB name, legacy backup marker and existing integration identifiers stay stable for compatibility.

## How to check the design

Run the [verification commands](../README.md#engineering-and-verification) from the repository root. These are useful places to begin reading the tests.

| Question | Tests |
| --- | --- |
| Does the planner separate an official deadline from suggested work? | [Advance planning](../tests/advance.test.js), [daily workflow](../tests/p6.test.js) |
| What context can a role receive? | [Memory](../tests/memory.test.js), [specialist contracts](../tests/agents.test.js), [bridge](../tests/agentBridge.test.js) |
| Can a stopped run or a revision preserve previous work? | [Controller scenarios](../tests/e2e/copilot.spec.js), [revision and reuse](../tests/e2e/p6.spec.js) |
| Does changing a reviewed package trigger another check? | [Package review](../tests/e2e/advance.spec.js) |
| Can records survive a reload or restore? | [Workspace safety](../tests/e2e/workspaceSafety.spec.js), [backup scenarios](../tests/e2e/p3.spec.js) |

These tests check software behavior with controlled inputs. They cannot measure the quality of a live model response, confirm a portal's current requirements or predict an interview outcome.
