# Cliper — Paid-Only Video Clipping Studio

Cliper is a full-stack web application (React + Tailwind CSS + FastAPI + yt-dlp + FFmpeg) with paid-only access, Email & Google Sign-In, Razorpay/Stripe webhook checkout, an Admin Panel, and zero clip watermarks.

## Deploy Everything to Render (Single Service)

The root [Dockerfile](Dockerfile) builds both the React frontend and the FastAPI + FFmpeg + `yt-dlp` backend into one web service via [render.yaml](render.yaml).

1. Push this repo to GitHub (`git init`, `git add .`, `git commit -m "Cliper"`, `git push`).
2. Go to **Render Dashboard → New + → Blueprint** and select your GitHub repo.
3. Render reads `render.yaml` automatically — enter your `DEFAULT_ADMIN_PASSWORD` (and payment keys when ready) and click **Apply**.
4. Once live, open `https://your-service.onrender.com` (frontend + `/api/*` run together on the same URL).

> **Note:** On Render Free (`plan: free`), the container sleeps after 15 minutes of inactivity and resets `/tmp/cliper.db` on restarts. Switch `plan: starter` and enable the `disk` section in `render.yaml` when going live with paying customers.

## Local Windows Run

```powershell
.\start-windows.bat
```
Open `http://localhost:8000/`.
