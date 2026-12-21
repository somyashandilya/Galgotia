/* global fetch, setTimeout, AbortSignal */
// Waits until a deployed service reports the commit that was just released, then exits 0. Exits 1 on timeout.
//   node scripts/wait-for-deploy.mjs --url https://api.example.com/healthz --commit <sha> [--timeout 900] [--interval 10]
// The service answers /healthz with {"ok":true,"commit":"<sha>"}; Render sets the commit itself. Without --commit it only waits for ok.
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : d; };
const url = arg('url'), commit = arg('commit'), timeout = Number(arg('timeout', 900)), interval = Number(arg('interval', 10));
if (!url) { console.error('usage: --url <health url> [--commit <sha>] [--timeout s] [--interval s]'); process.exit(2); }
const deadline = Date.now() + timeout * 1000; let last = 'no answer yet';
while (Date.now() < deadline) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    const b = await r.json().catch(() => ({}));
    if (r.status === 200 && b.ok === true && (!commit || b.commit === commit)) { console.log(`ready: ${url} (commit ${b.commit ?? 'not reported'})`); process.exit(0); }
    last = `status ${r.status}, commit ${b.commit ?? 'none'}`;
  } catch (e) { last = e.name === 'TimeoutError' ? 'timeout' : String(e.message).slice(0, 80); }
  console.log(`waiting for ${url}: ${last}`);
  await new Promise((res) => setTimeout(res, interval * 1000));
}
console.error(`NOT READY after ${timeout}s: ${url} (${last})`); process.exit(1);
