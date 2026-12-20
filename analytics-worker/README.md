# Expeditions award-share measurement

The game stays on GitHub Pages. The endpoint is empty by default, which
disables these events in production until a separate activation. Local,
non-canonical and embedded copies (including itch.io) do not send them.

## What the numbers mean

- `win`: first normally recorded, share-eligible win per tab session. If
  session storage is blocked, de-duplication is limited to the current page.
- `share_attempt`: first use of a direct social or native sharing control
  in a measured winning tab session. Native chooser launches can be
  cancelled. Copy text and Save image are deliberately excluded.
- `award_arrival`: an award link leads to the game, and the visitor clicks
  or presses a game key while the page is visible. Count one per page load.
  This measures engaged visits, not all redirects, preview fetches, social
  posts or distinct people. Forwarded links are also counted.

The browser sends only the event category and, for a share attempt, the
first channel. It does not send the score, award, mission, URL, referrer,
or a user/session ID. Tab-local flags do not leave the device. Browser
privacy preferences, blocked requests and disconnections can reduce counts.
The collector is a public browser endpoint, not authenticated proof of human
activity. Use counts as directional, never as a billing or verification metric.

## Activate separately from the game deployment

1. Create a Cloudflare Worker with `worker.mjs` as its module and add a
   Workers Analytics Engine dataset binding named `EXPEDITIONS_EVENTS`
   with dataset `expeditions_share_events`. Keep invocation logging and
   tracing off for this narrow collector to avoid retaining request data.
   The Worker code itself accepts only `POST /events` from the game origin
   and persists only allowlisted aggregate event dimensions.
2. Verify the endpoint in a staging test against a separate dataset, then
   put the approved HTTPS `/events` URL into the game’s
   `expeditions-analytics-endpoint` meta tag in a reviewed change.
   Removing the value disables new collection. No public query endpoint
   or read token belongs in the game.
3. Query from the Cloudflare account with an account-scoped analytics-read
   token. For example, the bucketed totals are:

```sql
SELECT blob1 AS event, blob2 AS channel, sum(_sample_interval) AS events
FROM expeditions_share_events
WHERE index1 = 'expeditions' AND timestamp >= NOW() - INTERVAL '30' DAY
GROUP BY event, channel
ORDER BY event, channel
```

Winning-session share rate is total `share_attempt` across the five channels
divided by `win` over the same period, when wins are nonzero. Read it over
a broad window: a long-lived tab may win and share on either side of a
date boundary. A sudden rise in visits doesn't imply the same rise in posts.

Update the award card generator's automatic redirect and fallback link
together when regenerating the unmodified social previews. Both should
target `../?from=award`. The published share URL and Open Graph URLs must
remain untagged. The repository test checks each generated award page.
