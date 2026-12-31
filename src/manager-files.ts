import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { FileTree } from '../config/gunesis/file-tree.ts';

/** Knows which of the app's files are the program's code, which are its tests, and what else belongs to a release. */
export class ManagerFiles {
  readonly #tree: FileTree;
  readonly #kinds = /\.(?:h|cpp)$/;
  /** The two programs begin here. Only the one for developers may have the stand-in. */
  readonly #players = 'manager/main_for_players.cpp';
  readonly #developers = 'manager/main_for_developers.cpp';
  readonly #standIn = 'manager/stand_in.cpp';
  /** For development only. The key opens nothing that others could reach, and is still not given to other apps. */
  readonly #others = ['kinds', 'development/certificate', 'development/key'];

  constructor(tree: FileTree) {
    this.#tree = tree;
  }

  /** The paths in `files`, with forward slashes. `code` is what both programs have. */
  async find(files: string): Promise<{ code: string[]; players: string[]; developers: string[]; tests: string[] }> {
    const [code, tests] = [await this.code(files, 'manager'), await this.code(files, 'tests')];
    if (code.length === 0) throw new Error('there is no C++ code yet: it belongs in the folder "manager" of the app\'s files, and its tests in "tests"');
    for (const path of [this.#players, this.#developers, this.#standIn]) if (!code.includes(path)) throw new Error(`${path} is missing`);
    if (!tests.some((path) => path.endsWith('.cpp'))) throw new Error('there are no tests: they belong in the folder "tests" of the app\'s files');
    const own = [this.#players, this.#developers, this.#standIn];
    return { code: code.filter((path) => !own.includes(path)), players: [this.#players], developers: [this.#developers, this.#standIn], tests: [...tests, this.#standIn] };
  }

  async code(files: string, folder: string): Promise<string[]> {
    return (await this.#tree.list(join(files, folder))).filter((path) => this.#kinds.test(path)).map((path) => `${folder}/${path}`);
  }

  async give(files: string, target: string): Promise<void> {
    for (const path of this.#others) {
      await mkdir(dirname(join(target, path)), { recursive: true });
      await copyFile(join(files, path), join(target, path)).catch(() => { throw new Error(`${path} is missing in the app's files`); });
    }
  }
}
