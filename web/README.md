# MYJOB web app

Next.js app. For now it shows the report screen with two sample analyses
(`app/samples/*.json`, the JSON printed by `npx tsx scripts/analyze.ts`).

```
npm install
npm run dev     # http://localhost:3000, add ?sample=ko or ?lang=ko
npm run build && npm run lint && npm test
```

## Running an analysis from the page

`/analyze` takes a resume and an optional job description as files (PDF, Word .docx, text; 3 MB together).

- Files wait in the browser's own storage (IndexedDB) and are sent to `POST /api/analyze` only for the analysis,
  which runs `lib/analyze.ts` and streams progress.
  The server keeps nothing at this step.
- Leaving through a link on the site asks whether to delete the files. Closing the tab only gets the browser's
  own generic question, so files left behind are shown, with a delete button, on the next visit.
- After the report, "Create share link" stores the report (`shared_report`) and gives a `/r/<id>` link.
  The files are stored with it (`shared_file`) only if the consent box is ticked; either way the browser copies are deleted.

It needs two environment variables, set in Vercel under Settings > Environment Variables:

- `DATABASE_URL`: the Supabase session pooler connection string.
- `ANTHROPIC_API_KEY`: Claude API key. Each analysis makes four calls.

Without both the page answers that the analysis is not set up.

The access code is paused. To bring it back, set `ACCESS_CODE_REQUIRED=1` and `ACCESS_CODE` (any phrase); visitors must then type it to run an analysis.

Each analysis costs money, so use is counted per day (UTC) in the `usage_count` table, per visitor (a hash of the network address) and for the whole site. Defaults, each changeable with an environment variable:

- `ANALYSES_PER_VISITOR_PER_DAY`: 5
- `ANALYSES_PER_DAY`: 200
- `SHARES_PER_VISITOR_PER_DAY`: 20
- `SHARES_PER_DAY`: 1000
- `SURVEYS_PER_VISITOR_PER_DAY`: 10
- `SURVEYS_PER_DAY`: 400
- `PINS_PER_VISITOR_PER_DAY`: 10
- `PINS_PER_DAY`: 2000
- `PIN_SEARCHES_PER_VISITOR_PER_DAY`: 30
- `PIN_SEARCHES_PER_DAY`: 5000

## The full map and pins

`/map` draws every occupation that has coordinates (`GET /api/map`, from `occupation.map_x` and `map_y`) and the pins on top (`GET /api/pins`).

- "Pin me" under a report (`components/PinMe.tsx`, `POST /api/pins`) stores a pin in `map_pin`: the place is the middle of the person's
  occupations weighted by share, the colour is theirs to pick, and the public card holds names, percentages and levels only (`cardFromReport` in `lib/pins.ts`).
- There are no accounts. The person gets a short code once (only its hash is stored); it finds or deletes the pin and is never part of a link.
  `/map?pin=<id>` is the link to share.
- Birth date (YYYYMMDD) and gender are stored only if the person ticks the box. They are never sent to a browser; `POST /api/pins/find`
  uses them (or the code) to answer with matching pin ids.
- The browser remembers its own pins under `myjob-pins`, so they are marked "My pin" and "Delete my data" removes them.
