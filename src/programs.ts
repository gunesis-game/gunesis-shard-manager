import type { ChildProcesses } from '../config/child-processes.ts';

/**
 * Every program that may run because of this app, also what its programs start themselves. The launcher ends any other.
 * Whoever reviews the app looks here first.
 */
export interface Programs extends ChildProcesses<
  | 'folder:Work/packages/gunesis-game-gcc/ucrt64/bin/g++.exe' // the compiler, and what it starts:
  | 'folder:Work/packages/gunesis-game-gcc/ucrt64/lib/gcc/x86_64-w64-mingw32/*/cc1plus.exe'
  | 'folder:Work/packages/gunesis-game-gcc/ucrt64/lib/gcc/x86_64-w64-mingw32/*/collect2.exe'
  | 'folder:Work/packages/gunesis-game-gcc/ucrt64/bin/as.exe'
  | 'folder:Work/packages/gunesis-game-gcc/ucrt64/bin/ld.exe'
  | 'folder:Work/packages/gunesis-game-gcc/ucrt64/x86_64-w64-mingw32/bin/as.exe'
  | 'folder:Work/packages/gunesis-game-gcc/ucrt64/x86_64-w64-mingw32/bin/ld.exe'
  | 'folder:Work/candidates/*/files/tests.exe' // the tests that the app has built, before a release, and what they start:
  | 'folder:Work/candidates/*/files/manager.exe'
  | 'folder:Work/candidates/*/files/manager_for_developers.exe'
  | 'folder:Work/candidates/*/files/shard.exe'
  | 'folder:Work/releases/*/files/tests.exe' // the longer tests afterwards
  | 'folder:Work/releases/*/files/manager_for_developers.exe' // the one that runs on this PC, and the servers it starts
  | 'folder:Work/releases/*/files/shard.exe'
> {}
