# MYJOB web app

Next.js app. For now it shows the report screen with two sample analyses
(`app/samples/*.json`, the output of `python -m myjob_pipeline.analyze --json`).

```
npm install
npm run dev     # http://localhost:3000, add ?sample=ko or ?lang=ko
npm run build && npm run lint
```

## Running an analysis from the page

`/analyze` sends pasted documents to `POST /api/analyze`, which runs `lib/analyze.ts`
(the TypeScript version of `pipeline/myjob_pipeline/analyze.py`) and streams progress.
It needs three environment variables, set in Vercel under Settings > Environment Variables:

- `DATABASE_URL`: the Supabase session pooler connection string.
- `ANTHROPIC_API_KEY`: Claude API key. Each analysis makes three calls.
- `ACCESS_CODE`: any phrase. Visitors must type it to run an analysis, because each one costs money.

Without all three the page answers that the analysis is not set up.
