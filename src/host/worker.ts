import { Runner, type ToHost } from './runner';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let runner: Runner | null = null;

ctx.onmessage = (e: MessageEvent<ToHost>) => {
  const m = e.data;
  if (m.type === 'start') {
    runner = new Runner(m.config, m.viewer, (s) => {
      const transfer: Transferable[] = [s.units.buffer, s.buildings.buffer];
      if (s.vis) transfer.push(s.vis.buffer);
      ctx.postMessage(s, transfer);
    });
  } else {
    runner?.receive(m);
  }
};

setInterval(() => runner?.advance(performance.now()), 8);
