# gunesis-shard-manager

An app for [cf-infra](https://github.com/gunesis-game/gunesis-infra-app), set up by `gunesis-infra-app`. It builds a program that starts servers when they are needed and looks after them, from its own C++ code, that of [gunesis-core](https://github.com/gunesis-game/gunesis-core) and that of [gunesis-shard](https://github.com/gunesis-game/gunesis-shard). It tests all three together, and runs the program on this PC while somebody needs it.

**The C++ code is not in this repo.** It is in the app's folder on each developer's PC. The app's page shows where that is.

| In the app's folder `files` | What it is |
|---|---|
| `manager/` | The code, `.h` and `.cpp` |
| `manager/main_for_players.cpp` | Where the program for players begins |
| `manager/main_for_developers.cpp`, `manager/stand_in.cpp` | Only in the program for developers, which only listens on its own PC. It believes who somebody says to be. |
| `kinds` | Which kinds of servers there are |
| `development/` | The certificate that all developers use, and its key. Other apps only get the certificate. |
| `tests/` | The tests, which become one program, `tests.exe`, and `tests.json`, as described in the README of `gunesis-infra-app` |

The certificate is made once for a team, with `manager_for_developers.exe make_certificate <folder>`.

## What happens after a change

It starts with a change in the app's folder, or with a new release of `gunesis-core` or `gunesis-shard`. Everything that changed is compiled into `manager.exe`, `manager_for_developers.exe`, `shard.exe` and `tests.exe`, the tests run, and if all passed, this is the new release.

## What other apps can ask

| Command | Input | Answer |
|---|---|---|
| `manager` | `{ "tests": true }` for one for tests, or nothing. `gunesis-blender` has one for tests of its own, because it can test at the same time as others. | `{ "address": "127.0.0.1:47310" }`. It is started if it does not run. |
| `stop` | The same | Ends it, and its servers. They lose nothing. |

The one for tests begins with an empty folder each time that it is started this way. Each ends by itself when no server has run and nobody was connected for three minutes, because the app cannot be updated while one of its programs runs. After a crash it is started again.

## Work on the app

```sh
pnpm install
pnpm run test
pnpm run try --data <a folder outside of any repo>
```

The tests use made-up code and the real compiler. `try` runs the app without the launcher, and keeps its files in the given folder.

- `src/manager-app.ts` says what is different about this app.
- `src/manager-files.ts` knows which files belong to which program.
- `src/manager-keeper.ts` keeps the program running while it is needed.
- `src/programs.ts` lists every program that may run.
