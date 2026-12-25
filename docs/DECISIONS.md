# Decisions

One line for each choice: the date, what was chosen, why, and what would change it.

| Date | Decision | Why | Look again when |
| --- | --- | --- | --- |
| 2026-12-23 | TypeScript 6.0.3, not 7 | The lint tool supports TypeScript up to 6.0 | typescript-eslint supports 7 |
| 2026-12-23 | PostgreSQL 18, not 19 | Version 19 has been out for five weeks, and the rule is three months | Mid-February 2027 |
| 2026-12-23 | MCP packages `server` and `client` 2.x | The older `sdk` package doesn't speak the 2026-07-28 protocol | |
| 2026-12-23 | A worker links the audit entries every second | Linking inside each change would make a customer's changes wait for each other | A customer asks for a link at once |
| 2026-12-23 | A kind of work starts at level 1 at each new customer | A good record at one customer proves little about another one's data | |
| 2026-12-23 | A what-if copy runs the real actions in a transaction that always ends in a rollback | A second engine for copies would sooner or later give other results than the real one | A copy needs more than 50 steps |
| 2026-12-23 | The agent learns while it sells. A fair test is for one question at a time | Testing a third of the deals cost more than it brought in the simulation | A customer closes thousands of deals a month |
| 2026-12-23 | One account in ten stays without the agent's growth work and keeps its share of the hours | It is the only fair way to see what the agent added | A customer doesn't want it. Then no growth number is shown |
| 2026-12-23 | The caretaker repairs alone only what can be undone | A wrong repair must never cost data | |
| 2026-12-23 | A signed mandate is the owner's answer in advance, and plain code checks each act against it | Asking 40 times would make the owner the slowest part, and an agent could talk itself past a rule that only stands in a prompt | An act inside the mandate turns out wrong |
| 2026-12-23 | Agents prepare acts, and one door carries them out | Only one place holds the keys, counts the limits and keeps the log | |
| 2026-12-23 | Three judges mark a choice, and the middle mark counts | In a public test, one judge marked the same idea between 48 and 71 of 100 | Judges agree within one point for 20 choices in a row |
| 2026-12-23 | Building stops by itself when the ten talks go badly | Agents never get tired of a bad idea, so a number has to stop them | |
| 2026-12-23 | One engineer on call stays, for emergencies only | The contract promises to be back within 30 minutes, and somebody must be able to stop the service when the agents are stuck | A year without a call |
| 2026-12-23 | The loop reads the inbox only when the file has been still for two seconds | An editor empties a file before it writes it again. In a test, the loop then lost the answer or read half of it | The inbox becomes a page instead of a file |
| 2026-12-24 | 20 modules in ten layers. Calls go down, events go up | No module needs itself through another, so each one can be built and tested alone | A module needs two others on a higher layer |
| 2026-12-24 | Lists are built in one of three ways, by the number of owners | One query for everybody took up to 14.7 seconds with 10 million contacts | The load test of task 2.6 shows other limits |
| 2026-12-24 | Numbers of custom fields are saved as float8 as well | Under the lock, PostgreSQL can't use an index on numeric or JSON | PostgreSQL marks numeric comparisons as leakproof |
| 2026-12-24 | Search is a function in the database with a role of its own | A plain text search under the lock took 7 to 9 seconds | The search moves to its own system |
| 2026-12-24 | Totals are kept by triggers, and shared deals are added for each viewer | Adding up a million deals at each look takes too long | A report needs a total that no trigger keeps |
| 2026-12-24 | One tool reads and writes a whole customer | Restore, move, test copy and export would otherwise become four tools | A customer is too large to copy in one night |
| 2026-12-24 | Reading actions leave no proof, only a line in the run | Agents read about three times as often as they change something, by our guess | A customer needs a log of every look (docs/QUESTIONS.md, 3) |
| 2026-12-24 | An email is saved as a draft before it is sent | When the line breaks, a draft that is gone went out. So nothing goes out twice | |
| 2026-12-24 | Git keeps the lines of both sides in `docs/PROGRESS.md` and `docs/DECISIONS.md` | Two agents write there at the same time, and each clash cost one more session | |
| 2026-12-24 | The loop puts protected files back itself, also the settings of Claude Code | A changed setting would already work in the next session | |
| 2026-12-24 | Agents may change the lists of the design, but never make a rule, a threat or a risk weaker | They need the lists to build. Without a floor, an agent could give itself more freedom by changing one word | |
| 2026-12-24 | Every address of the API is a POST | Names and email addresses never land in a log | |
| 2026-12-24 | Composition roots stand directly in `src/`, and `web/`, `infra/`, `tools/generate/` and `tools/dev/` stand beside it | A module may import only what `plan/modules.json` allows, and something has to put the modules together | |
| 2026-12-24 | One list of rules (`src/access/rules.ts`) answers both "may this person see it" and "which rows are in this list" | Two lists would sooner or later disagree, and the difference would be a leak | |
| 2026-12-24 | A record that is missing and one that is out of reach give the same answer | Otherwise somebody could find out which records exist | |
| 2026-12-24 | Every record is written through one place (`save.ts`) with one journal | History, undo, events and the audit entry then can't drift apart | |
| 2026-12-24 | An undo runs through the same path as every change, and needs the same rights as the change itself | An undo without a check of rights would be a way around them | |
| 2026-12-24 | A worker listens for work and looks again every few seconds. Temporal carries the long jobs in production | The product has to work without Temporal on one machine, and has to survive a dead worker in a large one | The jobs in the table are enough for the load test |
| 2026-12-24 | The product's own acts run as "system" with the person they act for | The audit log shows who is responsible also when nobody pressed a button | |
| 2026-12-24 | NestJS decorators are applied as plain function calls, and one controller serves all actions | Node runs our TypeScript without a build, and it can't read decorators. 263 controllers would say the same thing 263 times | Node reads decorators |
| 2026-12-24 | Tests run on PGlite in the test process, a new customer for each test, and again on a real PostgreSQL 18 | Fast enough to run after each step, and the real server shows what the small one hides | |
| 2026-12-24 | Every action passes the same eight checks | Right input, try-only, the same call twice, another customer, no right, an old version, undo, event and audit entry. Written once, nobody forgets one | |
| 2026-12-24 | A new customer gets its defaults in the same transaction as the customer itself | A half set-up customer can't exist | |
| 2026-12-24 | When somebody leaves, one job hands over everything in parts of 200, and an undo gives all of it back | A person may own 50,000 records | |
| 2026-12-24 | Lists of sanctions that are missing or old stop new customers, and a near hit waits for a person | A wrong yes here breaks the law | |
| 2026-12-24 | Merges and imports can be undone for 30 days | Mistakes of this size are found after days, not after minutes | |
| 2026-12-24 | Files: at most 50 MB, no programs, a link of five minutes only after a clean scan | One customer's file must never harm another one | |
| 2026-12-24 | Imports run in pieces of 500 rows, and each row's changes are told only up to 1,000 rows | A million events would hold up the work of everybody else | |
| 2026-12-24 | Points for duplicates add up like independent witnesses | Two weak hints together say more than one, and never more than certain | |
| 2026-12-24 | CSV and Excel files are read and written by our own code | The formats we need are small, and a library would read files from strangers with far more code | |
| 2026-12-24 | The price function lives in `catalog`, and `quotes` hands it on | Sales needs prices too, and may not call upwards | |
| 2026-12-24 | A yes counts for exactly the values that the person saw | Otherwise somebody could change the record between the question and the answer | |
| 2026-12-24 | Nobody approves their own request, also not as a stand-in | | |
| 2026-12-24 | A batch starts by the yes itself, after a random sample of up to 300 | A second button after the yes would only be forgotten | |
| 2026-12-24 | An email is "planned" until the provider has it, and "not sure" when the line broke. The provider's state decides, and after six looks a person | Nothing goes out twice, and nothing is called sent that wasn't | |
| 2026-12-24 | Hours and consent follow the country of the reader, and the strictest rule counts when the country isn't known | See `db/110_country_rules.sql`. A lawyer has to look at the rules before the first real message | A lawyer has cleared a country |
| 2026-12-24 | A voice that isn't a person's never calls until a lawyer cleared the country | | |
| 2026-12-24 | Personal mailboxes keep only mail with people the CRM knows. A shared inbox keeps everything | SPEC.md asks for it, and it is the least surprise for the person | |
| 2026-12-24 | The key of a mailbox stands in the vault, and the database holds only its name | | |
| 2026-12-24 | Skills belong to `access`, because lead routing and case routing both need them | | |
| 2026-12-24 | Closed deals keep their value, rate and owner, also when the owner leaves | A quarter that is over has to stay the same number | |
| 2026-12-24 | Forecast categories include the ones above them, and deals without an amount are counted as gaps | It is how sales leads read a forecast, and a silent zero would hide a mistake | |
| 2026-12-24 | Only leads without an owner are routed by themselves, and the clock for the answer counts working hours only | Nobody should lose a lead over a weekend | |
| 2026-12-24 | At most one message a day to one person, over all sequences | | |
| 2026-12-24 | A company that somebody moved by hand after the preview of a territory plan stays where it is | A person beats a plan | |
| 2026-12-24 | The sums of an offer stand on the quote, and the version holds the whole offer | Lists and approvals need the sums fast, and a sent version must never change | |
| 2026-12-24 | A signature counts only after we asked the service ourselves | A message to our address could come from anybody | |
| 2026-12-24 | Contracts that follow each other share one line of revenue | Growth, loss and renewal would otherwise count twice | |
| 2026-12-24 | PDF files use DejaVu fonts: Latin, Greek, Cyrillic, Arabic and Hebrew | The licence allows it, and no text goes to a font service | A customer needs Chinese, Japanese or Korean offers |
| 2026-12-24 | Numbers of quotes and contracts are never given out twice, also not after an undo | Two papers with one number are a problem in every audit | |
| 2026-12-24 | Migration files never change after they ran | | |
| 2026-12-24 | Databases sort names by the ICU rules, and moments keep millionths of a second | "Ä" next to "A" in every language, and paging never skips a row | |
| 2026-12-24 | Keys and webhook secrets are shown once. The database keeps a fingerprint, or the value locked in the vault | | |
| 2026-12-24 | The vault locks each value with a key per customer, made from a main key that never stands in the database | Works on one machine. A cloud vault takes its place through the same port | A customer brings a key of their own |
| 2026-12-24 | One job per webhook address, in order. The first failure holds up the rest | An outside system must never see the second change before the first | |
| 2026-12-24 | A company's own sign-in counts only after an entry in its DNS, and only for its own domains | Otherwise anybody could claim somebody else's people | |
| 2026-12-24 | People and programs have separate limits of calls | A program that runs wild must not lock people out | |
| 2026-12-24 | A caller is remembered for five seconds at most | Access has to end within 60 seconds everywhere | |
| 2026-12-24 | A program needs the scope `crm.write` to change anything | | |
| 2026-12-24 | Uploads are raw bytes with the name in a header | Names of files hold names of people, and addresses land in logs | |
| 2026-12-24 | The stand-in for the identity server starts only from the development command and the tests | The product itself has no way in without a real one | |
| 2026-12-24 | Files open from an address of their own, and only pictures, PDF and plain text are shown | A file from a stranger must never run inside the product's address | |
| 2026-12-24 | Exchange rates come from the daily file of the European Central Bank | Free, official and without a key | A customer needs a currency that isn't in it |
| 2026-12-24 | The web app has its own small store, router and word files instead of libraries, and native dialogs and popovers | Less than 250 KB for the first screen, and fewer strangers in the code | |
| 2026-12-24 | Words that may name a person never stand in an address | Addresses land in logs, histories and emails | |
| 2026-12-24 | Each action describes the rows inside its input once. The forms, the API description and the tools for agents take it from there | | |
| 2026-12-24 | Conditions know day words such as "14 days ago" | A saved view has to be right tomorrow as well | |
| 2026-12-24 | Panels on a record are added by the modules that own the data | The record screen never has to know all modules | |
| 2026-12-24 | A manager may switch off only the people below them. For anybody else it takes the right to change people | A test showed that a sales lead could switch off an admin | |
| 2026-12-24 | An action that isn't built yet never shows a button | | |
| 2026-12-24 | Browser tests start the product with the same command as everybody | So the command itself is tested | |
| 2026-12-24 | The menu shows changes first and questions second, and what matches best stands on top | SPEC.md 8 asks that the menu reaches every action | |
| 2026-12-24 | A finished long job names the run that takes it back | An undo that nobody finds isn't one | |
| 2026-12-25 | Each module lists the extra events that it sends, and a test fails when an event stands on no list | A listener on an event that nobody sends would wait forever | |
| 2026-12-25 | The product reads the words of an automation with its own small set of rules, and says which part it can't read. A model may read freer sentences later | It works without a model, and the same words always give the same steps | The agent runtime is live |
| 2026-12-25 | Trying an automation does the real work in a transaction that is always taken back | A guess of what would happen is wrong sooner or later. Nothing leaves the house, because sending waits for the end of the transaction | |
| 2026-12-25 | An automation works with the rights of the person who looks after it, and only this person or somebody who may publish changes it | Otherwise anybody could borrow the rights of an admin through an automation | |
| 2026-12-25 | A step that reaches somebody outside needs a yes when an AI step came before it, and a restricted step always needs one | Text from outside may have turned the AI step | |
| 2026-12-25 | An import doesn't start automations unless the automation says so | 50,000 old leads would get 50,000 emails | |
| 2026-12-25 | A version of an automation never changes in the database. A change makes a new version | Whoever put it live saw exactly these steps | |
| 2026-12-25 | A new lead without a named owner is given out by the routing rules, and stays with whoever added it when none fits | Two people should not wait for each other | |
| 2026-12-25 | An empty value inside a change empties the field, and an empty value anywhere else is left out | A form that clears a field has to work | |
| 2026-12-25 | Other programs start an automation at one kind of address, /hooks/<name>/<customer>/…, with the same answer for everything that is wrong, and a limit for each caller | An address that says why it refuses helps whoever is guessing | |
| 2026-12-25 | Managers may pause, retry and end their own automations | A lead who built something wrong has to stop it without waiting for an admin | |
| 2026-12-25 | There is no visual builder for automations. Words make the steps, the steps show as sentences, and a program may send steps as data | SPEC.md 6.3 asks for plain words, and two ways to build would have to stay the same | Customers ask for it |
| 2026-12-25 | The list of runs looks again every ten seconds while somebody watches it | A run begins and waits without an event, and one event for each step would hold up everything else | |
| 2026-12-25 | Only case.reply can ever go out without a yes. Emails and chats that the agent writes elsewhere always need one | SPEC.md section 7 allows one exception, and only there does the product know the case, the customer and the articles | |
| 2026-12-25 | An answer without a yes needs: the company switched it on, at least one live article for this reader, the same way and address as the last message, and no money, address, number, complaint or request for an exception in the question or the answer | Everything else is a decision, and a person makes it | |
| 2026-12-25 | There is a new action tenant.update for a company's own name, country, time zone, and whether its agent may answer alone | Nothing could switch the exception on, and a form for it was missing | |
| 2026-12-25 | A queue's own condition wins against the mailbox where the email came in | A shared mailbox takes everything, and a rule such as "invoices" is more exact | |
| 2026-12-25 | The one who gets the next case works now, has all the skills, has the least to do, knows it best and has waited longest. A queue without members belongs to everybody who may answer cases | Fair, and a small team has nothing to set up | |
| 2026-12-25 | Who works in a queue sees its cases, and the company and person of each case until it is closed | Nobody can help a customer without knowing who it is | |
| 2026-12-25 | Skills are typed as "French: 4", with a level from 1 to 5 and 3 when none is given | One line for each skill, and no table to fill in | |
| 2026-12-25 | A case follows the contract that runs, and its service level names the targets. Without one, the oldest level that is on counts | The promise in the contract is the one that the customer paid for | |
| 2026-12-25 | Only an answer of a person or of the agent stops the clock of the first answer. An automatic message or a macro that nobody sent doesn't | The customer waits for help, and not for a receipt | |
| 2026-12-25 | missed_at says that the time is over, told_at says that somebody was told | Both have to survive a restart, and nobody is told twice | |
| 2026-12-25 | A new target keeps the time that was used. After a case is opened again, the clock for solving goes on where it stood | SPEC.md 6.7, hard case 2, and a closed case is no reset button | |
| 2026-12-25 | An email finds its case by the thread, the number in the subject when the sender belongs to it, or alike words from the same person. In doubt it opens a new case | A wrong match shows one customer the case of another | |
| 2026-12-25 | An email that is older than the connection of its mailbox opens no case | Connecting a mailbox would otherwise open thousands of old cases | |
| 2026-12-25 | An unknown sender never becomes a person by itself. Somebody adds them with one click, and then their open cases move along | Spam would fill the list of people | |
| 2026-12-25 | Colleagues who answer from their own mail program count as our answer | People work where they are, and the clock has to be right | |
| 2026-12-25 | A case can be opened again for 14 days after it was closed. After that a new case follows the old one, also by hand | SPEC.md 6.7, hard case 3 | |
| 2026-12-25 | Goodwill is a proposal to the manager with the amount and the reason. After the yes, the owner of the case gets a task. The product moves no money | Money is a decision of a person, and the bill is in another system | |
| 2026-12-25 | The survey needs a yes for sales emails where the law of the country asks for one. One question, one click on a page, once for each case | A German court counts satisfaction surveys as advertising (BGH, 10 July 2018, VI ZR 225/17). A lawyer has to confirm it | A lawyer looked at it |
| 2026-12-25 | An automation leaves out people who may not be contacted, and goes on | One no among 500 people is normal, and stopping for it would hold up the other 499 | |
| 2026-12-25 | Articles have versions that hold all their languages. A person puts one live, and it is looked at again after 180 days | An answer is only as good as the article behind it | |
| 2026-12-25 | Articles are written in a small part of Markdown: headings, lists, bold words and links. Nothing else is shown | A text can then never bring code into the page of a customer | |
| 2026-12-25 | Portal people are kept apart from users. They sign in at the same identity server with a client of their own | A customer's sign-in can then never open the CRM | |
| 2026-12-25 | Names of public pages are words such as brightwell, and one word belongs to one customer. Addresses for one person are signed and end | An address that shows a number would tell how many customers there are | |
| 2026-12-25 | An update that brings a new part sets it up for customers who are here already, once, with the same start as for a new customer | Otherwise new parts would be empty for everybody but new customers | |
| 2026-12-25 | The post of npm start lies as files in a folder | Everybody can read what the product would have sent, and nothing leaves the computer | |
| 2026-12-25 | Host names of a customer's own for help centres are refused for now | They need certificates and a proof of the domain, and no outside account exists yet | A host can be reached from outside |
