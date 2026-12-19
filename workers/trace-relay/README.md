# Trace relay (Cloudflare Worker)

The trace provider (globe.theairtraffic.com) answers Vercel's network with a web page, so the backend asks this Worker to fetch the file instead. Free Cloudflare plan is enough.

Deploy once, from this folder:

    npm install
    npx wrangler login
    npx wrangler deploy
    npx wrangler secret put RELAY_SECRET      # paste a long random string

Then add two variables to the Vercel project (Production) and redeploy:

- `SKYTRACE_TRACE_RELAY_URL`: the `https://skytrace-trace-relay.<account>.workers.dev` address printed by `wrangler deploy`
- `SKYTRACE_TRACE_RELAY_SECRET`: the same string as `RELAY_SECRET`

Without them the backend does not use the relay.
