import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import type { AppPlace } from '../config/gunesis/app-place.ts';
import { FileTree } from '../config/gunesis/file-tree.ts';
import { JsonFile } from '../config/gunesis/json-file.ts';
import { PackageFolders } from '../config/gunesis/package-folders.ts';
import { ProgramStarter } from '../config/gunesis/program-starter.ts';
import { startTestRoot } from '../node_modules/.pnpm-config/@gunesis-game/pnpm-plugin-gunesis-infra/pnpmfile.mjs';
import { ManagerApp } from '../src/manager-app.ts';

/** Made-up code. The real one is never in this repo. */
const shared = { 'core/adding.h': '#pragma once\nint added(int one, int other);\n', 'core/adding.cpp': '#include "core/adding.h"\nint added(int one, int other) { return one + other; }\n' };
const server = {
  'shard/twice.h': '#pragma once\nint twice(int number);\n',
  'shard/twice.cpp': '#include "core/adding.h"\n#include "shard/twice.h"\nint twice(int number) { return added(number, number); }\n',
  'shard/main.cpp': '#include "shard/twice.h"\n#include <cstdio>\nint main() { std::printf("server %d\\n", twice(4)); }\n',
};
/** Says its settings and that it is ready, and ends when its input is closed. A file "crash" beside the settings ends it at once. */
const running = `#include "manager/run.h"
#include "shard/twice.h"
#include <cstdio>
#include <fstream>
#include <string>
#include <thread>
#include <chrono>
int run(const char *settings) {
	std::ifstream file(settings);
	for (std::string line; std::getline(file, line);) std::printf("%s\\n", line.c_str());
	std::printf("who %s\\nready %d\\n", who(), twice(5));
	std::fflush(stdout);
	std::thread([path = std::string(settings) + ".crash"] {
		while (true) {
			if (std::ifstream(path)) {
				std::remove(path.c_str());
				__builtin_trap();
			}
			std::this_thread::sleep_for(std::chrono::milliseconds(10));
		}
	}).detach();
	while (std::getchar() != EOF) {}
	return 0;
}
`;
const main = '#include "manager/run.h"\nint main(int, char **words) { return run(words[1]); }\n';
const own = {
  'manager/run.h': '#pragma once\nconst char *who();\nint run(const char *settings);\n',
  'manager/run.cpp': running,
  'manager/stand_in.cpp': '#include "manager/run.h"\nconst char *who() { return "anybody"; }\n',
  'manager/main_for_players.cpp': `${main}const char *who() { return "nobody"; }\n`,
  'manager/main_for_developers.cpp': main,
};
const tests = { 'tests/main.cpp': '#include "manager/run.h"\n#include <cstdio>\nint main() { std::printf("tested %s\\n", who()); }\n' };
const others = { kinds: 'kind a\n', 'development/certificate': 'public', 'development/key': 'made up' };

async function folder(t: TestContext): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'app-'));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }));
  return dir;
}

async function write(dir: string, files: Record<string, string>): Promise<void> {
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, name)), { recursive: true });
    await writeFile(join(dir, name), text);
  }
}

test('it waits for the code of the others', async (t) => {
  const dataDir = await folder(t);
  await write(join(dataDir, '@gunesis-game/gunesis-shard-manager/Work/files'), own);
  const root = await startTestRoot({ projects: [join(import.meta.dirname, '..')], port: 0, identity: { user: 'u', email: 'u@example.test' }, dataDir, clear: false, freshInstances: false });
  t.after(() => root.close());
  for (const end = Date.now() + 30_000; ; await wait(200)) {
    const page = await (await fetch(root.origin)).text();
    if (/Waiting for gunesis-core/.test(page)) return;
    assert.ok(Date.now() < end, `the page never said what it waits for:\n${page}`);
  }
});

test('the programs are built, and the one for work runs while it is needed', async (t) => {
  const programs = new ProgramStarter(), stop = new AbortController();
  // Before the folder is removed, because they run in it.
  t.after(() => programs.stop(5));
  const dir = await folder(t), tree = new FileTree();
  const packages = new PackageFolders(join(import.meta.dirname, '../package.json'), join(dir, 'packages'), tree, new JsonFile(join(dir, 'packages.json'), {}));
  const files = join(dir, 'files'), core = join(dir, 'core'), shard = join(dir, 'shard'), candidate = join(dir, 'candidate'), workspace = join(dir, 'workspace'), app = new ManagerApp(), log: string[] = [];
  const run = (program: string, options: readonly string[] = [], settings = {}) => programs.runWell(program, options, settings, stop.signal);
  const build = () => app.build({
    files, candidate, workspace, signal: stop.signal, run,
    joined: (name) => packages.joined(name),
    package: (name) => assert.fail(name),
    release: (name) => name === 'gunesis-core' ? core : name === 'gunesis-shard' ? shard : assert.fail(name),
    log: () => {},
  });
  await mkdir(candidate, { recursive: true });
  await write(core, shared);
  await write(shard, server);

  await assert.rejects(build, /belongs in the folder "manager"/);
  await write(files, { 'manager/run.h': own['manager/run.h'] });
  await assert.rejects(build, /main_for_players\.cpp is missing/);
  await write(files, own);
  await assert.rejects(build, /there are no tests/);
  await write(files, tests);
  await assert.rejects(build, /kinds is missing/);
  await write(files, others);
  await build();
  assert.deepEqual((await readdir(candidate)).sort(), ['development', 'kinds', 'manager.exe', 'manager_for_developers.exe', 'shard.exe', 'tests.exe']);
  assert.match((await run(join(candidate, 'shard.exe'))).output, /server 8/);
  assert.match((await run(join(candidate, 'tests.exe'))).output, /tested anybody/);
  // Only what the players get matters: nobody can be anybody there.
  assert.ok(!(await tree.hash(join(candidate, 'manager.exe'))).includes(await tree.hash(join(candidate, 'manager_for_developers.exe'))));

  let release: string | undefined;
  const place: AppPlace = {
    files, workspace,
    release: async () => release,
    start: (program, options, settings) => programs.start(program, options, settings),
    run, command: assert.fail, query: assert.fail,
    log: (text) => log.push(text),
  };
  const ask = (name: string, input?: unknown, from?: string) => app.answer({ kind: 'command', name, input, from }, place);
  await assert.rejects(ask('manager'), /no release yet/);
  release = candidate;
  // Two who ask at the same moment get the same one.
  assert.deepEqual(await Promise.all([ask('manager'), ask('manager')]), [{ address: '127.0.0.1:47310' }, { address: '127.0.0.1:47310' }]);
  assert.equal(programs.running().length, 1);
  assert.match(programs.running()[0]!.output(), /who anybody/);
  assert.deepEqual(await ask('manager', { tests: true }), { address: '127.0.0.1:47311' });
  assert.equal(programs.running().length, 2);
  // Two apps can test at the same time, and none stops the manager of the other.
  assert.deepEqual(await ask('manager', { tests: true }, 'gunesis-blender'), { address: '127.0.0.1:47312' });
  assert.equal(programs.running().length, 3);
  await ask('stop', { tests: true }, 'gunesis-blender');
  assert.deepEqual(await ask('manager', { tests: true }, 'gunesis-godot'), { address: '127.0.0.1:47311' });
  assert.equal(programs.running().length, 2);
  assert.match((await app.page()).flatMap(({ lines }) => lines ?? []).join('\n'), /Runs since[^]*Runs since/);

  // It is started again after a crash, and the one for tests begins empty only when it is asked for.
  const kept = join(workspace, 'manager-tests/kept'), first = programs.running()[1]!;
  await writeFile(kept, '');
  await writeFile(join(workspace, 'manager-tests.settings.crash'), '');
  assert.ok((await first.ended).code! > 6);
  for (const end = Date.now() + 10_000; !programs.running().some(({ id }) => id > first.id); await wait(20)) assert.ok(Date.now() < end, 'it was not started again');
  assert.match(log.join('\n'), /has crashed, and is started again/);
  assert.deepEqual(await ask('manager', { tests: true }), { address: '127.0.0.1:47311' });
  await readdir(dirname(kept)).then((names) => assert.ok(names.includes('kept')));
  await ask('stop', { tests: true });
  assert.equal(programs.running().length, 1);
  await ask('manager', { tests: true });
  await readdir(dirname(kept)).then((names) => assert.ok(!names.includes('kept')));
  await ask('stop', { tests: true });
  await ask('stop');
  await wait(100);
  assert.equal(programs.running().length, 0);
  await assert.rejects(ask('other'), /there is no command "other"/);
});
