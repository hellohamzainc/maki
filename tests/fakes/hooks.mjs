const here = new URL('./', import.meta.url);
let real = new Set(), stub = new Set();
export function initialize(data) { real = new Set(data?.real || []); stub = new Set(data?.stub || []); }
export async function resolve(spec, ctx, next) {
  if (spec.startsWith('https://www.gstatic.com/firebasejs/')) return { url: new URL('firebase.mjs', here).href, shortCircuit: true };
  if (!real.has('crypto') && /(^|\/)crypto\.js$/.test(spec) && ctx.parentURL?.includes('/js/')) return { url: new URL('crypto.mjs', here).href, shortCircuit: true };
  if (/(^|\/)idb\.js$/.test(spec) && ctx.parentURL?.includes('/js/')) return { url: new URL('idb.mjs', here).href, shortCircuit: true };
  if (stub.has('ui') && /(^|\/)ui\.js$/.test(spec) && ctx.parentURL?.includes('/js/')) return { url: new URL('ui.mjs', here).href, shortCircuit: true };
  return next(spec, ctx);
}
