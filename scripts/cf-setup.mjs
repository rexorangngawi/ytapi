// Optional manual run of the Cloudflare domain setup (npm run cf:setup).
// Normally not needed: with CF_TUNNEL=true the server does this by itself on first start.
import { cfDomain } from '../src/lib/cf-mode.js';
import { ensureDomainTunnel, setupPlan } from '../src/lib/cf-setup.js';
import { resolveBinary } from '../src/lib/tunnel.js';
import { log } from '../src/lib/ui.js';

const domain = cfDomain();
if (!domain) {
  log.err('setup', 'set CF_DOMAIN in .env first, e.g. CF_DOMAIN=yt.apime.cyou');
  process.exit(1);
}
try {
  if (setupPlan(domain) === 'none') {
    log.ok('setup', `nothing to do, ${domain} is already set up`);
  } else {
    await ensureDomainTunnel({ binary: await resolveBinary(), domain });
    log.ok('setup', `done, start the server with CF_TUNNEL=true`);
  }
} catch (err) {
  log.err('setup', err.message);
  process.exit(1);
}
