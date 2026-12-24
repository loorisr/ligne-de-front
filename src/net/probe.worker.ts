import { probe } from './probe';

for (const hash of probe()) postMessage(hash);
