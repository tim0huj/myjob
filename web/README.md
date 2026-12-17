# MYJOB web app

Next.js app. For now it shows the report screen with two sample analyses
(`app/samples/*.json`, the output of `python -m myjob_pipeline.analyze --json`).

```
npm install
npm run dev     # http://localhost:3000, add ?sample=ko or ?lang=ko
npm run build && npm run lint
```

## Running an analysis from the page

`/analyze` takes a resume and an optional job description as files (PDF, Word .docx, text; 3 MB together).

- Files wait in the browser's own storage (IndexedDB) and are sent to `POST /api/analyze` only for the analysis,
  which runs `lib/analyze.ts` (the TypeScript version of `pipeline/myjob_pipeline/analyze.py`) and streams progress.
  The server keeps nothing at this step.
- Leaving through a link on the site asks whether to delete the files. Closing the tab only gets the browser's
  own generic question, so files left behind are shown, with a delete button, on the next visit.
- After the report, "Create share link" stores the report (`shared_report`) and gives a `/r/<id>` link.
  The files are stored with it (`shared_file`) only if the consent box is ticked; either way the browser copies are deleted.

It needs three environment variables, set in Vercel under Settings > Environment Variables:

- `DATABASE_URL`: the Supabase session pooler connection string.
- `ANTHROPIC_API_KEY`: Claude API key. Each analysis makes three calls.
- `ACCESS_CODE`: any phrase. Visitors must type it to run an analysis, because each one costs money.

Without all three the page answers that the analysis is not set up.
