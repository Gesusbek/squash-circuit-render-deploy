// Render Free spins down after 15 minutes without inbound traffic.
// Request the public endpoint through Render's edge while this instance is running.
export function startRenderKeepalive(env = process.env, {
  request = globalThis.fetch, schedule = setInterval, cancel = clearInterval,
  log = console
} = {}) {
  if (env.RENDER !== 'true' || env.RENDER_SERVICE_NAME !== 'squash-circuit' || env.RENDER_KEEPALIVE === '0')
    return () => {};
  let url;
  try {
    const origin = new URL(env.RENDER_EXTERNAL_URL);
    if (origin.protocol !== 'https:' || !origin.hostname.endsWith('.onrender.com') || origin.username || origin.password)
      return () => {};
    url = new URL('/api/platform/state', origin).href;
  } catch { return () => {}; }

  let pending = false, reportedSuccess = false, reportedFailure = false;
  const timer = schedule(async () => {
    if (pending) return;
    pending = true;
    try {
      const response = await request(url, { signal: AbortSignal.timeout(15000), redirect: 'error' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      await response.text();
      if (!reportedSuccess) log.info('Render keepalive request succeeded.');
      reportedSuccess = true;
      reportedFailure = false;
    } catch {
      if (!reportedFailure) log.warn('Render keepalive request failed.');
      reportedFailure = true;
    } finally { pending = false; }
  }, 6 * 60 * 1000);
  timer.unref?.();
  return () => cancel(timer);
}
