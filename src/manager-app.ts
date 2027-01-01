import type { AppPlace } from '../config/gunesis/app-place.ts';
import type { AppRequest } from '../config/gunesis/app-request.ts';
import type { BuildPlace } from '../config/gunesis/build-place.ts';
import { CppCompiler } from '../config/gunesis/cpp-compiler.ts';
import { FileTree } from '../config/gunesis/file-tree.ts';
import type { PagePart } from '../config/gunesis/page-part.ts';
import type { ProjectApp } from '../config/gunesis/project-app.ts';
import { ManagerFiles } from './manager-files.ts';
import { ManagerKeeper } from './manager-keeper.ts';

/**
 * Builds a program that starts and looks after servers, from its C++ code and that of `gunesis-core` and `gunesis-shard`,
 * tests it together with them, and runs it on this PC while somebody needs it. The code is in the app's folder and never
 * in this repo.
 */
export class ManagerApp implements ProjectApp {
  readonly uses = ['gunesis-core', 'gunesis-shard'];
  readonly gives = ['development/certificate'];
  readonly #tree = new FileTree();
  readonly #files = new ManagerFiles(this.#tree);
  readonly #compiler = new CppCompiler(this.#tree);
  /** For work, always at the same port. */
  readonly #work = new ManagerKeeper('work', 47_310, false);
  /** For tests. Its folder is emptied before each start. */
  readonly #tests = new ManagerKeeper('tests', 47_311, true);
  /** Apps that can test at the same time as others, and so have one for tests of their own. Otherwise one would stop that of the other. */
  readonly #testsOf = new Map([['gunesis-blender', new ManagerKeeper('tests-of-blender', 47_312, true)]]);
  /** All are part of Windows. */
  readonly #libraries = ['ws2_32', 'secur32', 'crypt32', 'ncrypt', 'bcrypt', 'winmm'];

  async build(place: BuildPlace): Promise<void> {
    const core = place.release('gunesis-core'), shard = place.release('gunesis-shard'), libraries = this.#libraries;
    const { code, players, developers, tests } = await this.#files.find(place.files);
    const servers = await this.#files.code(shard, 'shard'), main = 'shard/main.cpp', only = (paths: readonly string[]) => paths.filter((path) => path.endsWith('.cpp'));
    if (!servers.includes(main)) throw new Error(`${main} is missing in the release of gunesis-shard`);
    await this.#files.give(place.files, place.candidate);
    const server = only([...await this.#files.code(core, 'core'), ...servers.filter((path) => path !== main)]), both = [...server, ...only(code)];
    await this.#compiler.build(place, [
      { name: 'shard.exe', sources: [...server, main], libraries },
      { name: 'manager.exe', sources: [...both, ...players], libraries },
      { name: 'manager_for_developers.exe', sources: [...both, ...developers], libraries },
      { name: 'tests.exe', sources: [...both, ...only(tests)], libraries },
    ], [place.files, core, shard]);
  }

  /**
   * `manager` gives the address of the program, and starts it if it does not run. `stop` ends it. With `{ "tests": true }`
   * as input both mean the one for the tests of the app that asks.
   */
  async answer({ kind, name, input, from }: AppRequest, place: AppPlace): Promise<unknown> {
    const forTests = typeof input === 'object' && input !== null && 'tests' in input && input.tests === true, keeper = forTests ? this.#testsOf.get(from ?? '') ?? this.#tests : this.#work;
    if (kind === 'command' && name === 'manager') return { address: await keeper.address(place) };
    if (kind === 'command' && name === 'stop') {
      await keeper.stop();
      return {};
    }
    throw new Error(`there is no ${kind} "${name}"`);
  }

  async page(): Promise<readonly PagePart[]> {
    const [work, ...tests] = [this.#work, this.#tests, ...this.#testsOf.values()].map((keeper) => ({ title: `Manager for ${keeper.name}`, lines: keeper.lines() }));
    return [{ ...work!, buttons: [{ label: 'Start', command: 'manager' }, { label: 'Stop', command: 'stop' }] }, ...tests];
  }
}
