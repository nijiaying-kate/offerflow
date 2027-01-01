# How OfferFlow became OfferBloom

[Project overview](../README.md) · [Architecture](architecture.md) · [Release notes](../CHANGELOG.md)

This is a retrospective on an independently developed personal tool. The early sections link to the original decisions and code. The later sections describe design iterations grouped into the 3.0 release. Examples use fictional applications.

## August 2026 · Why start with a table?

I was already keeping track of opportunities. A Feishu Base or spreadsheet was a good place to collect links in bulk. The trouble began when I had to act on a row. A listing might lead to another portal. The next date might arrive in an email. An interview a few weeks later might refer to a project description I had already rewritten.

Three questions kept recurring.

- Have I already considered this role, perhaps under another search term?
- What has to happen before the next deadline, and where is the original instruction?
- Which version of my experience did this employer actually see?

Adding columns helped until the answers began to have histories of their own. One role could have several rounds, drafts and messages. One project description could belong to several roles. I needed to follow those relationships without duplicating the underlying material.

The [first project note](https://github.com/nijiaying-kate/OfferBloom/commit/3ef88a7) deliberately left the technology stack open. [Requirements](product-requirements.md), [navigation](information-architecture.md) and the [initial data model](data-model.md) came first. A single person had to be able to use the tool without opening an account or moving private documents into a shared service. That choice made backups and recovery part of the product from the start.

## September 2026 · 1.0 gave a lead a history

The [first working application](https://github.com/nijiaying-kate/OfferBloom/commit/18519a4) took in tabular leads, supported screening and connected jobs to materials, resume drafts, interviews and weekly reviews. A job became the place to resume work after closing the browser.

An early change was small enough to overlook. [Inline editing](https://github.com/nijiaying-kate/OfferBloom/commit/738cfd5) let me correct an opportunity from the overview. Asking someone to leave a list just to update the next action made the list harder to keep accurate. That lesson returned later when the navigation grew.

The [v1.0.0 snapshot](https://github.com/nijiaying-kate/OfferBloom/tree/v1.0.0) was tagged retrospectively at the last revision before platform integration. Its package still reports 0.1.0. The [MVP notes](mvp-implementation.md) preserve what worked and what was left open.

## December 20 · 2.0 moved the first decision upstream

A useful tracker revealed the cost of filling it. Different searches returned overlapping listings. A familiar title could hide a hard experience requirement. Reading every result in full took time away from the applications that deserved it.

The [R-Agent integration](https://github.com/nijiaying-kate/OfferBloom/commit/4ea308d) grouped repeated results, surfaced reasons for a match and exposed possible gaps. A score could help decide what to read first. Eligibility still required the original posting.

The most important interaction was the distinction between three actions.

| Action | Consequence |
| --- | --- |
| Shortlist locally | Save a private decision for later. |
| Mark interest on the platform | Change an external account and potentially signal interest. |
| Confirm an application | Allow a submission using the resume associated with that account. |

This separation shaped every later automation decision. Reducing repetitive reading was useful. Collapsing these actions into a single button would have made the consequences harder to understand. [2.0 snapshot](https://github.com/nijiaying-kate/OfferBloom/tree/v2.0.0)

## December 24 · 2.1 separated the draft from the evidence

Once I had a shortlist, most of the work happened between choosing a role and sending an application. The same project needed a different emphasis depending on the role. Editing a master copy in place made it hard to reconstruct an earlier submission.

[2.1](https://github.com/nijiaying-kate/OfferBloom/commit/db9d44a) introduced live A4 editing, English and Japanese starting formats, reusable paragraphs and daily activity. Three versions acquired distinct meanings. A **base** is maintained over time. A **role copy** is a place to experiment. A **submission snapshot** preserves what the applicant says was sent. That last distinction later determined which resume an interview coach could safely use.

## December 24 · 2.2 separated discovery from submission

Suppose I find one role on LinkedIn and apply through the company portal. Counting each channel independently can turn one application into two. Keeping only the portal loses the source that helped me find it.

[2.2](https://github.com/nijiaying-kate/OfferBloom/commit/13554aa) kept discovery and application routes on the same job. It added LinkedIn capture and weekly review, and retired the standalone Overview and Import jobs pages. Import history remained useful even after the navigation changed. Manual totals still lack enough identity to deduplicate reliably.

[Mynavi support](https://github.com/nijiaying-kate/OfferBloom/commit/e6e403a) followed. The design question became how to preserve the rules of each platform while letting a person plan one day across all of them.

## December 27 to January 1 · The work between releases

### A planner connection that changed direction in one day

On December 27, [standalone tasks and optional two-way synchronization](https://github.com/nijiaying-kate/OfferBloom/commit/d47802d) briefly placed task management in two products. A completed task and a submitted application are different facts. If a task was edited in both tools, which copy should determine tomorrow's agenda? Should crossing off “prepare application” change a job record?

[The next revision](https://github.com/nijiaying-kate/OfferBloom/commit/ae9f37f) gave task ownership back to Life in Bloom. OfferBloom can read a filtered local backup. This costs freshness when the backup is old, but makes the boundary easy to explain. Editing the planner cannot silently advance an application. The two products remain independent.

### One day, several platforms and two mailboxes

[Guopin, resume tools and application journeys](https://github.com/nijiaying-kate/OfferBloom/commit/98ce7eb) brought more work into the same product. [Ordering pending applications by deadline](https://github.com/nijiaying-kate/OfferBloom/commit/aec942f) made it possible to choose the next task without visiting every platform. The [five-section redesign](https://github.com/nijiaying-kate/OfferBloom/commit/1f69817) organized the app around recurring activities. [Public resume templates survived the merge](https://github.com/nijiaying-kate/OfferBloom/commit/95e4343).

Two less visible changes protected that design. A [grading test](https://github.com/nijiaying-kate/OfferBloom/commit/82e1e8e) had depended on private evidence rules. Separating the fixture made the public behavior reproducible. [Separate mailbox views](https://github.com/nijiaying-kate/OfferBloom/commit/c113f46) kept accounts and their message histories distinct while bringing confirmed actions into one agenda. The [January 1 consolidation](https://github.com/nijiaying-kate/OfferBloom/commit/c9cd531) connected the queues and simplified the dashboard.

### A daily interface has a different success criterion

A long list of features made a poor morning routine. The recurring actions needed to be easy to reach even on a busy day. I kept the five sections, shortened the daily preview and moved comparisons, checks and less frequent actions closer to the record they concern.

I explored several visual directions. The first had the warmth I wanted. Three alternatives did not improve the experience, so the fifth design, E, simplified the first. Pink, green and purple became choices within one layout. Changing the mood of a daily workspace should never require learning a new navigation system. The [current dashboard](images/today.png) shows the result.

## 3.0 · From recording progress to coordinating preparation

A single drafting request still meant repeatedly selecting a posting, finding the relevant project, recalling an employer's constraints and explaining the next step. These tasks have different inputs and failure modes. A company lookup needs very little personal context. A resume draft needs evidence. An interview after submission needs a specific historical document.

I chose one controller and six specialist roles because the **handoffs** mattered. Each role has a defined task, permitted inputs and an expected result. A local rule can decide that a receipt needs checking before another draft is useful. A person can inspect the result, stop and return later. The same Codex connection handles the requested generation work.

The following labels describe development passes inside this release. They are not separate Git tags.

### P0 · Decide what the system may remember

A folder full of documents still leaves the reader to find the right paragraph. Local retrieval ranks excerpts from career materials against the posting and preserves their sources. Preferences influence priorities, while approved lessons can guide practice. A preferred writing style is never evidence that an event happened. The controller can inspect current status before choosing a goal.

### P1 · Give each handoff an owner

Discovery extracts the brief. Matching checks fit and can request verification. Research sees only the company and role. Matching then revisits the evidence with company context. Resume tailoring drafts a new copy. Application management prepares answers and checks. Coaching works from the relevant version. This explains how six specialists can cover seven stages and why an ordinary run can be shorter.

### P2 · Make generated work inspectable

A polished paragraph can be hard to audit. Source references, visible task history, comparisons and review pauses give the reader a path back to the inputs. A draft with missing references needs attention. Even a valid quotation can be interpreted incorrectly.

Language also became a product decision. A Japanese entry sheet may ask how a problem was approached. An English resume may have room for one line about the result. A Chinese application may emphasize role fit and delivery. Each version can select different stories and order them independently. The writing policy favors strong verbs, individual decisions and supported outcomes. It keeps projected benefits distinct from measured results.

### P3 · Turn prior work into reusable examples

Repeated applications made a long resume a poor source for short form answers. Project stories preserve the problem, a personal decision, alternatives and evidence. A form can impose byte or character limits. A mock interview can ask for the detail that did not fit. Keeping practice separate from real interviews also keeps weekly reporting meaningful.

### P4 · Make preparation fit the day

A free half hour and an uninterrupted afternoon support different work. Time budgets and planning modes let the user choose how much to take on. Application packages keep the selected resume, answers and attachments together. Follow-up practice and weekly review can inform the next session. Comparisons need enough observations, and silence from an employer remains an unknown outcome.

### P5 · The missing priority

A high-priority employer had a deadline on the calendar but was missing from the three tasks surfaced for today. Waiting until the closing date would leave too little time to prepare. Adding a fourth row would only have moved the problem.

The planner now works backwards. A standard preparation path can start 14 days ahead. Complex or high-priority work can begin 21 days ahead. Subsequent checkpoints at 7, 5, 3, 1 and 0 days suggest drafting, verifying requirements, reviewing materials and checking the result. The official cutoff stays visible. A suggested preparation date never changes it.

This also gave suggested tasks a clearer purpose. A user can delegate preparation early, keep an application on hold and still see the risk of a deadline approaching.

### P6 · Make progress mean what actually happened

A message can contain a timed assessment and an application deadline. The preparation work may overlap. Completing one obligation still leaves the other open. The dashboard and agenda now use the same upcoming actions across 48 hours, seven days and fourteen days. Planning accounts for uninterrupted time, known appointments and unknown test durations.

A hold can apply to a job, cohort, role or employer. A suggested task can open the relevant workflow for inspection. A revised resume can be compared with an earlier version in the same language to find affected drafts and references. These choices keep preparation, personal approval and confirmed submission separately observable.

## Why the name and the major version changed together

**OfferFlow** described the sequence of applications. **OfferBloom** keeps the original “Offer” and pairs it with the idea of work developing over time. The local names are **花见** in Chinese and **花見** in Japanese. The interface keeps the familiar five destinations, and the old storage identifiers remain in place.

I chose **3.0** because the starting question changed again. In 1.0 it was “Where did I leave this application?” In 2.0 it was “Which opportunity deserves my time?” In 3.0 it is “What can I prepare now, what evidence supports it, and what still needs my decision?” The version marks that product change. It does not require a new database.

## What I would check next

The most useful evaluation would follow individual decisions. Did an important role surface early enough? Could I trace a claim back to the right project? Did the interview use the submitted copy? Was it obvious which action would affect an external account? The [architecture guide](architecture.md) links these questions to tests and limitations. Test coverage alone cannot establish better hiring outcomes.
