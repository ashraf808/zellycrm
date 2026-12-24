# Interfaces

Text of the technical plan of 24 December 2026. Drawings are described in words. `db/design/`, the lists in `plan/` and `SPEC.md` win when they say something else.

One line in a list defines an action. From this line come the button, the address of the public API, the tool for AI agents, the step in an automation and the test. So all ways in can do the same, and all of them pass the same checks.

## Four kinds of risk

| Risk | Actions | Examples | What our agent may do |
| --- | --- | --- | --- |
| Read | 51 | Find records, show a total, try a copy | Always, within the rights of its person |
| Internal | 110 | Change a deal, log a call, write a draft | Depends on the level of this kind of work |
| External | 14 | Send an email, a quote or a text message | After a yes. Only a reply from help articles and the customer’s own records can go out alone, at level 4 |
| Restricted | 94 | Delete, export, change rights, put prices live | Only after the yes of an admin, each time |

Of the 218 actions that change something, 179 can be undone. The other 39 say why not. 9 actions are for people alone, such as saying yes. 8 are run only by our own connections, when something comes in from outside. The agents that build the product can raise the risk of an action, and never lower it.

## One action, from the list to the answer

This is the line of one action. The language for the input is short, and a question mark means that a field may be left out.

```json
{
  "name": "deal.change_stage",
  "title": "Move a deal to another stage",
  "risk": "internal",
  "work": "pipelines-stages-deals",
  "undo": "yes",
  "event": "deal.stage_changed",
  "input": {
    "dealId": "id",
    "stageId": "id",
    "version?": "int"
  }
}
```

A program calls it like this:

```http
POST /v1/deal/change_stage
Authorization: Bearer …
Idempotency-Key: 7f3c2d1a-9e44-4b7e-8a51-0c6d1f2e3b4a

{ "dealId": "0190a000-0000-7000-8000-000000000001",
  "stageId": "0190a000-0000-7000-8000-000000000042" }
```

There are three kinds of answer. **200** means done, and the answer shows what was read back after saving:

```json
{ "run": "0190a000-0000-7000-8000-0000000000f1",
  "record": { "type": "deal", "id": "0190a000-0000-7000-8000-000000000001" },
  "version": 8,
  "saved": { "name": "Acme renewal", "stage": "Contract" },
  "repeated": false }
```

**202** means that nothing was done yet, because a person has to agree first. The answer names the approval and shows each value before and after. After the yes, the same call goes through.

**400 to 599** means that it didn’t work, and `code` says why:

```json
{ "type": "https://example.com/errors/changed_meanwhile",
  "title": "Somebody changed the record in the meantime",
  "status": 409, "code": "changed_meanwhile", "version": 9,
  "instance": "0190a000-0000-7000-8000-0000000000f2" }
```

## Rules for each call

- **Every call is a POST.** Addresses land in logs, so names and email addresses never stand in one.
- **A retry key** stands in each call that changes something. When the line breaks, the program sends the call again with the same key, and the work is done once at most.
- **`Try-Only: true`** shows what would change and saves nothing.
- **A key acts for one person** and can never do more than that person. It ends by itself after a year at the latest.
- **At most 200 records** fit in one call. More go through an import, which runs as a long job.
- **Lists** come in pages of 50, or up to 200. The next page starts after the last row, not at a page number, so nothing is skipped or shown twice.
- **Starting limits** are 10 calls a second for each key and 100 for each customer. Above that, the answer says how many seconds to wait.
- **Reading calls** run in a transaction in which the database refuses every change.

## Errors

The errors follow a public standard, [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html).

| Code | Status | What it means | What to do |
| --- | --- | --- | --- |
| `input_wrong` | 400 | The request doesn’t fit the action | Correct the fields named in `fields`. Sending it again unchanged gives the same error. |
| `not_signed_in` | 401 | There is no valid key | Get a new key. |
| `not_allowed` | 403 | This person may not do this | Ask an admin. `rule` names the rule that says no. |
| `limit_reached` | 403 | A limit of the plan, the person or the agent is reached | `why` names the limit. An admin can raise it. |
| `tenant_blocked` | 403 | This customer is blocked | Only the export of all data works. |
| `not_found` | 404 | Not found, or not visible to this person | Both cases get the same answer, so nobody learns that a hidden record exists. |
| `changed_meanwhile` | 409 | Somebody changed the record in the meantime | Read the record again. `version` is the number that it has now. |
| `key_used` | 409 | This retry key belongs to a different request | Use a new key for a new request. |
| `still_running` | 409 | The first call with this key is still running | Wait, and send it again with the same key. |
| `stopped` | 409 | An admin has stopped this work | Wait until an admin lets it go on. |
| `no_undo` | 409 | This can’t be undone | `why` says what helps instead, or which value was changed since. |
| `on_hold` | 409 | A legal hold is on | Nothing about this person can be deleted before the hold ends. |
| `too_large` | 413 | The request is too large | Send at most 200 records in one call, or use an import. |
| `rule_broken` | 422 | A rule forbids this | `rule` names it, and `fields` names the values. |
| `no_consent` | 422 | This person may not be contacted | `why` says which rule or which no it is. |
| `too_many` | 429 | Too many calls | Wait for the seconds in `Retry-After`. |
| `broken` | 500 | Something went wrong on our side | Nothing was changed. Send it again with the same key. `instance` finds it in the log. |
| `not_saved` | 500 | The saved record didn’t match the request, so nothing was changed | Send it again with the same key. |
| `outside_down` | 502 | A connected system doesn’t answer | It is tried again by itself. The run shows the state. |
| `read_only` | 503 | Only reading works at the moment | Wait for the seconds in `Retry-After`. |
| `too_slow` | 504 | The answer took too long | Make the filter narrower, or ask for it as a report. |

## Events

Each action that changes something sends one event, and there are 159 kinds. An event is saved in the same step as the change, so there is never a change without its event, and never an event without its change.

```json
{ "id": "0190a000-0000-7000-8000-0000000000e7",
  "topic": "deal.stage_changed",
  "at": "2027-03-01T09:00:00Z",
  "tenant": "0190a000-0000-7000-8000-00000000000a",
  "record": { "type": "deal", "id": "0190a000-0000-7000-8000-000000000001" },
  "run": "0190a000-0000-7000-8000-0000000000f1",
  "by": "agent" }
```

- The events of one record arrive in order. Events of different records can overtake each other.
- A listener that fails tries again after 5 seconds, 1 minute, 10 minutes, 1 hour and then every 6 hours, for three days. After that, an admin sees it.
- An event holds no values. So a program can’t learn from an event what its person may not see.

## Webhooks

A webhook tells another program that something happened. It follows the public description [Standard Webhooks](https://www.standardwebhooks.com/).

- Three headers come with each message: its number, the time and a signature. The receiver checks the signature and refuses anything older than five minutes.
- While the secret is being changed, both the old and the new one count for 24 hours.
- The receiver answers within 10 seconds. Otherwise the message comes again, for three days.
- An address that fails for three days is switched off, and an admin hears about it. Later the missed messages can be sent again.

## Tools for other AI agents

Other agents reach the product through MCP, a common way for AI agents to use tools. An agent gets confused by hundreds of tools, so it sees 24.

| Tool | What it does |
| --- | --- |
| `find_actions` | Searches all actions by what somebody wants to do |
| `describe_action` | Shows the input, the answer, the risk and the undo of one action |
| `read_with_action` | Runs an action that only reads, and refuses all others |
| `run_action` | Runs any action, or only tries it |
| 20 direct tools | `record_find`, `record_get`, `account_create`, `account_update`, `contact_create`, `contact_update`, `lead_create`, `activity_log`, `task_create`, `task_complete`, `deal_create`, `deal_update`, `deal_change_stage`, `deal_set_next_step`, `metric_get`, `mail_draft`, `meeting_find_times`, `record_history`, `case_create`, `article_find` |

The outside agent signs in as one person, with OAuth. It gets the same questions for a yes as our own agent. Each tool says whether it only reads, reaches somebody outside, or can destroy something.

## How the interface may change

- Within version 1, new actions and new fields can appear. Nothing is removed or renamed, and nothing that could be left out becomes a must.
- A version 2 would run beside version 1 for at least 24 months. Each answer of version 1 would then name its last day.
- A computer compares each new description of the API with the one before. A change that could break a program stops the release.
