import { EventEmitter } from 'node:events';

/**
 * In-process signal that the change log grew. Live listeners (the SSE stream) use it to nudge
 * devices to pull. It carries only the cursor, never financial data.
 */
export const changeBus = new EventEmitter();
changeBus.setMaxListeners(100);

let scheduled = false;
/** Called from recordChange inside a transaction. Fires once, after the transaction has committed. */
export function signalChange(): void {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => { scheduled = false; changeBus.emit('changed'); });
}
