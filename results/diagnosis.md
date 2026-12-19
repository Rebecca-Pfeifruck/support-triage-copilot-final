# The failure I investigated: D5

| | Baseline before | RAG before | Baseline final | RAG final |
|---|---|---|---|---|
| Correct status | 3/8 | 8/8 | 4/8 | 8/8 |
| Expected evidence retrieved | n/a | 8/8 | n/a | 8/8 |
| Median latency | 846 ms | 1482 ms | 933 ms | 1409 ms |

Within each run, both versions used the same model, output schema, prompt and account lookup. Only the documents differed. The full answers are in [`before`](before/summary.md) and [`final`](final/summary.md).

## The failure

Ticket D5: "SSO keeps sending me back to the sign-in screen."

RAG chose the right status, `needs_info`, and cited the right section. But its question was incomplete. `AUTH-02#login-loop` says to collect the identity provider name **and the exact error**, and the question never asks for the error text.

## Diagnosis

- **Not retrieval:** `AUTH-02#login-loop` was the top result.
- **Not the status:** `needs_info` is correct.
- **The prompt:** it asked for "one specific question", which pushed the model to drop details the section lists.

## The change

One line in `src/prompt.ts`:

- **Before:** "For needs_info: fill question with one specific question; set next_action and draft to null."
- **After:** "For needs_info: use it whenever the customer must supply or confirm something. Fill question, asking for every detail the cited section says to collect, including the exact error text if it names one; set next_action and draft to null."

## Before and after

| | D5's question |
|---|---|
| Before | "Could you please confirm if the page shows any error, and share when the loop occurred and your identity provider name?" |
| Final | "What is the identity provider name and the exact error, or if the page shows no error, please confirm that and share when the loop occurred." |

Answers vary between runs, so I also ran D5 eight times with each prompt. It asked for both required details in 1 of 8 runs before the change and 8 of 8 after.

## Other changes in the final run

`final` is the submitted code, so it includes more than the D5 change:

- **D8:** the first rerun after the D5 change returned `recommend` for D8, an account that does not exist. `src/schema.ts` now rejects that and the model retries. D8 was then correct in 20 of 20 repeated runs.
- **Missing job ID:** a stuck export with no job ID was escalated in 6 of 10 runs. A prompt rule now says to ask for a missing detail first, and 20 of 20 runs did.
- **Citations:** `src/schema.ts` also rejects a RAG `recommend` that cites none of the retrieved sections.
