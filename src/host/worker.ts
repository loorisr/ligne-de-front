import { Runner, type FromHost, type ToHost } from './runner';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let runner: Runner | null = null;

ctx.onmessage = (e: MessageEvent<ToHost>) => {
  const m = e.data;
  if (m.type === 'start') {
    const reply = (r: FromHost): void => {
      if (r.type !== 'snap') return ctx.postMessage(r);
      const transfer: Transferable[] = [r.snap.units.buffer, r.snap.buildings.buffer];
      if (r.snap.vis) transfer.push(r.snap.vis.buffer);
      ctx.postMessage(r, transfer);
    };
    runner = new Runner(m.config, m.viewer, reply, m.from, m.net);
  } else {
    runner?.receive(m);
  }
};

setInterval(() => runner?.advance(performance.now()), 8);
