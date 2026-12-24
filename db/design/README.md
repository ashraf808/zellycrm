# New tables start here

The design of the first version has been built, so its files now stand in `db/` with the same numbers.
A new table starts in this folder, together with its line in `plan/modules.json`. When its module is built, the file moves to `db/` and gets the next free number.
`node scripts/architecture.mjs check` reads both folders.
