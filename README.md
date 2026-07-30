# MBE Drill

An adaptive MBE practice app, built for Kurt's Florida Bar prep. Ports the
question-writing and adaptive-selection conventions from the
`florida-bar-mbe` skill into a standalone web app.

No build step, no dependencies — plain HTML/CSS/JS with a local question
bank, served as static files.

## Run it

From this directory:

```bash
python3 serve.py
```

This prints two URLs:
- `http://localhost:8000` — open on this Mac
- `http://<lan-ip>:8000` — open on your iPhone, **as long as the iPhone is on
  the same Wi-Fi network as this Mac** and this script is still running

## Put it on your iPhone home screen

1. Make sure `python3 serve.py` is running on the Mac.
2. On the iPhone, open Safari and go to the `http://<lan-ip>:8000` address
   printed above.
3. Tap the Share icon → **Add to Home Screen**.
4. Launch it from the home screen icon — it opens full-screen, no Safari
   chrome.

## Known limitation

Because the app is loaded over a plain `http://` LAN address (not
`localhost` and not `https://`), iOS Safari won't register a service
worker, so there's no true offline mode — the Mac needs to be running
`serve.py` and reachable on the same Wi-Fi each time you open the app.
Your progress data itself (IndexedDB) is stored on the iPhone and persists
fine between sessions; only the app's static files need the Mac.

If you ever want it reachable from anywhere (cellular data, different
Wi-Fi), the same static files can be deployed to any static host
(Netlify, Vercel, GitHub Pages, etc.) with zero code changes — that just
needs an account of your own, so it's left as a future option rather than
done automatically here.

## Backing up progress

Your attempt history lives in the browser's IndexedDB on whichever device
you use. Use **Export progress** on the Home screen periodically to download
a JSON backup, and **Import progress** to restore it (e.g. after clearing
Safari data, or to move history to a different device).

## Growing the question bank

Questions live in `data/questions/<subject>.json`, one file per subject.
Each entry follows this shape:

```json
{
  "id": "torts-negduty-014",
  "subject": "Torts",
  "subtopic": "Negligence — Duty & Breach",
  "tier": "HIGH",
  "stem": "...100-180 word fact pattern...",
  "call": "Will the plaintiff prevail?",
  "choices": { "A": "...", "B": "...", "C": "...", "D": "..." },
  "correct": "B",
  "explanations": { "A": "...", "B": "...", "C": "...", "D": "..." },
  "trap": "2-4 sentence trap-to-internalize note"
}
```

Append new questions to the relevant file — no other changes needed, the
adaptive selector picks them up automatically. Subtopic strings must match
`js/taxonomy.js` exactly.
