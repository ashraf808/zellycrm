# Connections

Text of the technical plan of 24 December 2026. Drawings are described in words. `db/design/`, the lists in `plan/` and `SPEC.md` win when they say something else.

Every outside system is connected with the same kit. It reads changes, puts them in order, compares, saves through the same actions as everybody else, and reads back what the other side saved.

*Diagram: Both directions wait in line, and both are read back (How the sync works in both directions)*

- A change there comes here
- A change here goes there
- Other system: tells us that something changed
- Inbox: saved first, in the order of each record
- Compare: with the last known values of both sides
- Conflict?: a rule decides, the log keeps both
- Action layer: saves it like any other change
- Event: somebody changed a record here
- Waiting line: one per system, people first
- Write: within the calls that the admin allows
- Read back: is it saved there as we sent it?
- Link: now knows both sides again

## How each system tells us about a change

The time limits in this table decide how the sync is built. When we were away for longer than a system keeps its changes, the sync compares everything once.

| System | How a change reaches us | What to respect |
| --- | --- | --- |
| Salesforce | It sends change events through its Pub/Sub API | It keeps them [for 72 hours](https://developer.salesforce.com/docs/platform/pub-sub-api/guide/event-message-durability.html). After a longer break, we compare everything |
| HubSpot | It calls our address, with up to 100 changes in one call | We answer within 5 seconds. It tries [up to 10 times in 24 hours](https://developers.hubspot.com/docs/api-reference/error-handling) |
| Gmail | It tells us that a mailbox has changed, and we fetch what is new | The subscription ends unless we renew it [at least every 7 days](https://developers.google.com/workspace/gmail/api/guides/push). We renew it every day |
| Microsoft 365 | The same, for mail and calendar | A subscription lives [under seven days](https://learn.microsoft.com/en-us/graph/api/resources/subscription?view=graph-rest-1.0), or under one day when it carries the content |
| Slack | It calls our address for each message to the agent | We answer [within three seconds](https://docs.slack.dev/apis/events-api/) and do the work afterwards |
| Microsoft Teams | It calls our address for each message to the agent | The same way of working |
| WhatsApp | It calls our address for each message | A free reply is possible [for 24 hours](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages) after the last message of the customer. After that, only an approved template |
| Signature, payment, accounting | They call our address, and we look into the system | The message itself is never believed. We read the state from the system |

Every address that others call does the same four things. It checks the signature and the time, saves the message, answers at once, and leaves the work to a worker.

## Rules of the sync

1. **One inbox for each system.** A change is saved before anything happens with it. A change that comes twice is known by its number.
2. **Order counts for each record.** Changes of one record wait for each other. Different records don’t.
3. **The link knows both sides.** For each record, it keeps the ID there, the ID here and the last known values of both. So the sync sees who changed what.
4. **Our own change is no news.** What we wrote ourselves comes back as a change. The sync knows it by its value and skips it.
5. **A conflict has a rule.** A person wins against an agent. Otherwise the later change wins. The log keeps both, and one click puts the other one back.
6. **Read back, then report.** After writing, the sync reads the record in the other system and compares. Only then it counts as done.
7. **A budget for calls.** The customer’s admin sets how many of the daily calls we may use. Changes by people go first when it gets tight.
8. **Fields are known by their ID.** When somebody renames a field there, the sync finds it again, and no value goes wrong.
9. **Rights stay as they are there.** Nobody sees more here than in the old CRM. When it isn’t clear, we show less.

## The first load

The sync reads the list of fields and proposes which field there is which field here. An admin says yes. Then all records come in through the way that the system offers for large amounts. At the end, the sync compares the numbers of records and the sums on both sides, and shows each difference. Only after that the first change goes out.

## When the other side is down

| What happens | What the sync does |
| --- | --- |
| A call fails | It tries again after 5 seconds, 30 seconds, 2 minutes and 10 minutes, then every hour |
| Ten calls in a row fail | It stops calling, and looks once a minute whether the system is back |
| The system is back | All waiting changes go out in their order |
| The daily calls are used up | Changes wait until the next day. The status says so |
| The sign-in has expired | The right person gets a message with a link to the page of the provider. We never ask for a password |
| One change is refused each time | It goes to a list for the admin, with the reason. The changes after it go on, except for the same record |

## Messages that go out

An email that goes out twice is worse than one that is late. So each message is a row with a state, and it moves only forward.

1. **Planned.** The text, the person and the time are fixed.
2. **Checked.** Just before sending, code looks at the consent, the time of day in the other country, the limits and the list of people who said no.
3. **Handed over.** The provider has it. For email, we save a draft in the mailbox first and then send that draft.
4. **Confirmed.** The provider or the mailbox shows it.

When the line breaks between 3 and 4, the state is “not sure”. For email, code then looks for the draft. A draft that is gone went out. Other providers are asked by the number of the message. If nobody can say, a person decides, and nothing is sent twice on a guess.

| Channel | Comes in | Goes out | Its own rule |
| --- | --- | --- | --- |
| Email | From each connected mailbox and from shared addresses | Through the person’s own mailbox. Campaigns go through a sending service | Private mail stays private. Only mail with people in the CRM is kept |
| Calendar | Meetings and changes | Invitations, new times, cancellations | The calendar decides when both differ |
| WhatsApp, text message | Every message to the customer’s number | Replies and approved templates | A yes for this channel must be on file |
| Web chat | From the website and the portal | At once, or by email when the visitor has left | It says at the start that it is an AI |
| Phone | Calls through the phone provider | Calls by a person. Calls by an AI voice only in countries that allow it | No recording without a yes at the start of the call |
