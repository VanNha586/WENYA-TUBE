// Short-lived Web Worker for deciphering YouTube TV stream URLs off the main UI thread
import libSource from '../../vendor/ejs/lib.min.js.txt';
import coreSource from '../../vendor/ejs/core.min.js.txt';
import { prepareEjsSolver } from './solver-context.js';

let solver;

self.onmessage = (event) => {
  const { id, type, source, operation, value } = event.data || {};
  try {
    if (type === 'prepare') {
      solver = prepareEjsSolver(libSource, coreSource, source);
      self.postMessage({ id, result: true });
    } else if (type === 'solve' && solver) {
      self.postMessage({ id, result: solver.solve(operation, value) });
    } else {
      throw Error('Invalid worker message');
    }
  } catch {
    self.postMessage({ id, error: true });
  }
};
