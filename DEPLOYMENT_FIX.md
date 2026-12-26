# DUBBER AI — API 404 deployment fix

## What was wrong
The project already defines `POST /api/dub/upload/init` in `server.ts`, and the React client calls that route using a same-origin relative URL. A Vercel static/frontend deployment does not automatically run this Express server. Therefore `/api/dub/upload/init` returns Vercel's 404 when the page is opened on the Vercel domain.

This application is a stateful Express + FFmpeg service (chunk upload sessions, in-memory video/job maps, SSE progress, and local media files). Do not deploy only `dist/` as a static Vercel site and expect the API to work.

## Recommended deployment (Render Docker)
1. Push this project to a Git repository.
2. In Render, choose **New + → Blueprint** and select the repository containing `render.yaml`.
3. Deploy the `dubber-ai` service. The Docker image installs FFmpeg, builds the React frontend, and starts the Express API which also serves the frontend.
4. Add required AI provider secrets (for example `GEMINI_API_KEY`) in the Render service Environment settings.
5. Open the Render service URL, e.g. `https://<your-service>.onrender.com`, not the old Vercel frontend URL.
6. Verify `https://<your-service>.onrender.com/api/health` returns JSON containing `"ok":true`.
7. Refresh the app and import a video. The frontend's `/api/...` requests will now reach the same Express server.

## Important
- The included Render blueprint uses a persistent disk mounted at `/var/data` and configures `DUB_DATA_DIR` accordingly.
- Use a paid persistent service plan with enough disk/RAM for your video sizes. The application currently accepts videos up to 500 MB; hosting request/body limits and available disk must also support this.
- The in-memory upload sessions and job maps are process-local. Run one service instance; do not scale horizontally without moving sessions/jobs to shared storage and a shared state store.
- Vercel may still be used for a separate static preview, but the production app should be opened from the Express backend URL unless you implement and maintain a separate API proxy plus compatible backend architecture.
