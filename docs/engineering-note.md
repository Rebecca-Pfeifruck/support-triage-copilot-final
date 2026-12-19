# Engineering note: support triage copilot

## How I worked

I built this project with Claude as my coding assistant. Claude wrote the code, and I directed the work: I made the main choices, decided when to move to the next phase, and sent work back when I wasn't happy with it.

## Initial plan

Before any code was written, I went through the open questions in the assignment and settled the main choices. The plan follows the assignment, one phase at a time:

1. **Baseline:** the ticket goes to Gemini, and code checks the answer against one output schema.
2. **RAG:** the 4 closest document sections from Supabase are added, and only those can be cited.
3. **Account lookup:** a read-only MCP tool that handles unknown accounts and timeouts.
4. **Approval:** drafts wait for a person, and approved tickets are saved in SQLite.
5. **Evaluation:** both versions run on the eight tickets, followed by one failure, its diagnosis and a fix.

I chose Gemini, Supabase and a simple web page.

## Why a fixed workflow

Every ticket goes through the same steps in the same order. I chose this over letting the model decide which tools to call, for three reasons:

- **Fair comparison:** the baseline and RAG always get the same account details.
- **Safe failure:** if the lookup times out, code asks for a retry and the model never gets to guess the plan.
- **Easy to test:** the same ticket always triggers the same steps.

The downside is that the lookup depends on a list of keywords, so unusual wording could miss one.

Approval works the same way. The model only writes the draft. A ticket is created only when a person clicks Approve, whatever the customer or the model wrote.

## A suggestion I reviewed and revised

The assistant's first version of the prompt worked on the eight tickets, but a new ticket gave a wrong result:

> "Our scheduled export for A207 has been stuck for four hours."

The app should have asked for the job ID, because the policy says to ask when it is missing. Instead, it escalated in 6 of 10 runs. The same policy also says to escalate after two hours, and the prompt didn't say which comes first.

So this rule was added to the prompt:

> "If a supplied section says to ask for a detail when it is missing, and the ticket does not give that detail, use needs_info and ask for it, even when the issue also meets an escalation threshold."

After the change, the app asked for the job ID in 20 of 20 runs. Tickets that should escalate still did, and RAG stayed at 8 out of 8.
