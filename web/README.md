# MYJOB web app

Next.js app. For now it shows the report screen with two sample analyses
(`app/samples/*.json`, the output of `python -m myjob_pipeline.analyze --json`).

```
npm install
npm run dev     # http://localhost:3000, add ?sample=ko or ?lang=ko
npm run build && npm run lint
```
