// Lucrătorul web care rulează programul elevului pe teste, fără să blocheze pagina.
import { compile, run } from './pascal.js';

self.onmessage = (ev) => {
  const { id, source, tests, maxSteps } = ev.data || {};
  const c = compile(source || '');
  if (!c.ok) { self.postMessage({ id, compileError: c.error }); return; }
  (tests || []).forEach((t, index) => {
    const result = run(c.program, { stdin: t.stdin || '', files: t.files || {}, maxSteps: maxSteps || 5_000_000 });
    self.postMessage({ id, index, result });
  });
  self.postMessage({ id, done: true });
};
