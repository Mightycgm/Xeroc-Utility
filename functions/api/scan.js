import worker from '../../cloudflare-worker/link-checker-worker.js';

export async function onRequest(context) {
  return worker.fetch(context.request, context.env, context);
}
