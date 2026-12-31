import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AppPlace } from '../config/gunesis/app-place.ts';
import type { StartedProgram } from '../config/gunesis/started-program.ts';

/** Keeps one manager running while somebody needs it. It ends by itself when nobody does, and is started again after a crash. */
export class ManagerKeeper {
  readonly name: string;
  readonly #port: number;
  readonly #empty: boolean;
  /** After how many seconds without a server and without a game it ends. As long as it runs, the app cannot be updated. */
  readonly #unused = 180;
  /** How many seconds it may take until it is ready, less than another app waits for an answer. */
  readonly #patience = 6;
  /** So many crashes in a row are too many. */
  readonly #most = 5;
  #program: StartedProgram | undefined;
  #starting: Promise<string> | undefined;
  #stopping = false;
  #crashes = 0;
  #last: string[] = ['Not running. It starts when an app asks for it.'];

  constructor(name: string, port: number, empty: boolean) {
    this.name = name;
    this.#port = port;
    this.#empty = empty;
  }

  /** Where it listens. Starts it if it does not run. */
  address(place: AppPlace): Promise<string> {
    this.#crashes = 0;
    return this.#ask(place, this.#empty);
  }

  async stop(): Promise<void> {
    this.#stopping = true;
    try {
      await this.#starting?.catch(() => {});
      await this.#program?.finish();
    } finally {
      this.#stopping = false;
    }
  }

  lines(): readonly string[] {
    return this.#program === undefined ? this.#last : [`Runs since ${this.#program.since.toLocaleTimeString('en-GB')}`, ...this.#said(this.#program.output())];
  }

  #ask(place: AppPlace, empty: boolean): Promise<string> {
    return this.#starting ??= this.#start(place, empty).finally(() => this.#starting = undefined);
  }

  async #start(place: AppPlace, empty: boolean): Promise<string> {
    const address = `127.0.0.1:${this.#port}`;
    if (this.#program !== undefined) return address;
    const release = await place.release();
    if (release === undefined) throw new Error('there is no release yet');
    const folder = join(place.workspace, `manager-${this.name}`), settings = join(place.workspace, `manager-${this.name}.settings`);
    if (empty) await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    await mkdir(folder, { recursive: true });
    const path = (...parts: string[]): string => join(...parts).replaceAll('\\', '/');
    await writeFile(settings, [
      `folder ${path(folder)}`, `kinds ${path(release, 'kinds')}`, `port ${this.#port}`, `unused ${this.#unused}`,
      `certificate ${path(release, 'development/certificate')}`, `key_file ${path(release, 'development/key')}`, 'key gunesis manager for developers', '',
    ].join('\n'));
    const program = place.start(join(release, 'manager_for_developers.exe'), [settings]);
    this.#program = program;
    const ended = program.ended.then(({ code, output }) => {
      this.#last = [`Ended with ${code ?? 'force'}`, ...this.#said(output)];
      return code;
    }, (error: Error) => {
      this.#last = [`Could not be started: ${error.message}`];
      return 2;
    }).then((code) => {
      this.#program = undefined;
      return code;
    });
    const ready = await this.#isReady(program, ended);
    void ended.then((code) => this.#afterwards(place, code)).catch((error: Error) => place.log(`The manager for ${this.name} is not started again: ${error.message}`));
    if (!ready) throw new Error(`the manager is not ready: ${this.#said(program.output()).at(-1) ?? 'it says nothing'}`);
    return address;
  }

  async #isReady(program: StartedProgram, ended: Promise<number | null>): Promise<boolean> {
    let over = false;
    void ended.then(() => over = true);
    for (const end = Date.now() + this.#patience * 1000; Date.now() < end && !over;) {
      if (/^ready \d+/m.test(program.output())) return true;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return false;
  }

  /** Codes up to 6 are its own decision, or something that would only happen again. */
  async #afterwards(place: AppPlace, code: number | null): Promise<void> {
    if (this.#stopping || (code !== null && code >= 0 && code <= 6)) return;
    if (++this.#crashes > this.#most) throw new Error('it has crashed too often');
    place.log(`The manager for ${this.name} has crashed, and is started again`);
    // Its servers still run, so its folder is kept, also for tests.
    await this.#ask(place, false);
  }

  #said(output: string): string[] {
    return output.split(/\r?\n/).filter((line) => line !== '').slice(-8);
  }
}
