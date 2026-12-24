# Your first day

After about three hours, the agents can start. From then on they do all the work, and `owner/YOUR-PART.md` lists the few moments when they need you again.

## 1. Prepare the computer (20 minutes)

Use a computer or a small rented server that can stay on day and night. It must hold no private files and no live keys, because the agents run commands on it by themselves. Claude Code checks each risky command first, and still it can miss one.

- **On your own Mac**, make a new user of the type Standard for the agents, in System Settings under Users & Groups. Do everything below in that user. Then your own Desktop, Documents and Downloads stay closed to them. Move this folder there through `/Users/Shared`, which every user can open.
- **On Windows**, use WSL, which is Linux inside Windows.

Install three things. On a Mac, the first two ask for the name and password of an administrator.

1. Node.js, the LTS version, from nodejs.org. It has to be 22.18 or newer.
2. Git. On a Mac, open Terminal and run `xcode-select --install`.
3. Claude Code. Run the line below, open a new Terminal window, run `claude` and sign in. End it with `/exit`.

        curl -fsSL https://claude.ai/install.sh | bash

You need a paid Claude plan or an account in the Claude Console. With a plan, the agents use the limits of that plan. When one is reached, `--forever` waits and tries again every 30 minutes. With a Console account you pay for each session.

A different model finds different mistakes. So you can let another Claude model check the work: add `"--model", "fable"` to the command under `review` in `plan/config.json`. It uses more of your plan, and not every plan has it. Another coding agent works too, if it takes a prompt, does the work in the folder and then ends.

## 2. Check the folder (10 minutes)

Open Terminal, type `cd` and a space, drag this folder into the window and press Enter. Then run these lines one by one.

    npm install
    npm run check
    git init -b main
    git config user.name "Your name"
    git config user.email "you@example.com"
    git add -A
    git commit -m "Start"
    node scripts/ready.mjs

The second line takes a minute or two. Near its end it says how many tests passed, and nothing may say "failed". The last line looks at the computer and runs one tiny session with Claude Code. It must end with "This computer is ready". If one of the two doesn't, paste its lines into a chat with Claude.

## 3. Open the accounts (90 minutes)

| Account | What for | Where the key goes |
| --- | --- | --- |
| Claude, a paid plan or the Console | Runs the twelve agents | Sign in on that computer |
| Code hosting, a private project | Keeps every version | Access for this one project only |
| Cloud, a test account | Test servers | The vault of that cloud |
| One model host with EU servers | Runs the open-weight models | The same vault |
| Company mailbox, with one address for sales, one for law and one for help | Letters to and from the company | The same vault |
| A virtual card for the agents, from your bank or a card service | Purchases inside the mandate | The same vault |
| Password vault | Holds every other key | |

Never paste a key into a chat, a file in this folder or the inbox. The agents tell you the name of the key and its place in the vault, and you put it there.

Set the limit of the mandate at the card and at each account that offers one. Then a limit holds even when our code has a mistake.

## 4. Sign the mandate (30 minutes)

Read `owner/MANDATE.md`, change the limits in `owner/mandate.json` until you agree with them, and sign it. Without your name in that file, everything still works, but the agents stop and ask before each act.

## 5. Set the budget of the agents (5 minutes)

Open `plan/config.json`. The limits start low on purpose.

- `session_usd`: the most that one session may cost.
- `day_usd`: the most for one day.
- `total_usd`: the most for everything. Raise it when you have seen the first results.
- `lanes`: how many building tasks run side by side. `office_lanes` does the same for company, sales, law and money.

The planned speed costs about $180 on a day when both building lanes are full, and up to $270 when the office lane is full too. With $100 a day, the agents work about half as fast. With a Claude plan you don't pay these dollars. They show what the same work costs at list price, and the limits still count in them.

## 6. Start (5 minutes)

    node scripts/loop.mjs --dry-run     shows what would start
    node scripts/loop.mjs --once        does one task and stops
    node scripts/loop.mjs --forever     builds, sells and runs the company until you stop it

The first task prepares the list of accounts from step 3, and then something waits for you in `owner/INBOX.md`. Look at the results of a few tasks before you use the last line.

A Mac falls asleep, and then the agents stop. So plug it in, leave it open, and start the last line like this:

    caffeinate -is node scripts/loop.mjs --forever

## After that

- When something needs you, it stands in `owner/INBOX.md` with the reason and the minutes. Write your answer under "Your answer:".
- You can make the first ten talks quicker. Write the names of people you know who run sales operations into a new file `owner/people-i-know.md`, with how you know them. The agents write to them first. The plan works without it.
- Once a week, read the page in `docs/reports/weekly/`. It takes ten minutes, and the agents don't wait for it.
- `node scripts/plan.mjs acts` shows what reached somebody outside, and which rule allowed it.
- To stop everything at once, make an empty file named `STOP` in this folder. Delete it to go on.
- To take the mandate back, delete your name from `owner/mandate.json`.
