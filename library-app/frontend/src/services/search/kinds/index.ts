import { registerSearchKind } from '../kinds';
import { KINDS_V6 } from './v6';
import { KINDS_V7 } from './v7';
import { KINDS_V8 } from './v8';
import { KINDS_V9 } from './v9';

let done = false;
/** Registers every lane's kinds once. Never edited by a lane. */
export function registerLaneKinds(): void {
  if (done) return;
  done = true;
  [...KINDS_V6, ...KINDS_V7, ...KINDS_V8, ...KINDS_V9].forEach(registerSearchKind);
}
