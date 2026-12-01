# An Việt Admin

Host console for booking inquiries and AI trip plans. Separate from the guest frontend.

## Local

```bash
cp .env.example .env
npm install
npm run dev
```

Open http://localhost:3848

```
NEXT_PUBLIC_API_URL=http://localhost:4851
```

Backend (`../backend`) must be running with:

```
ADMIN_PASSWORD=your-password
CORS_ORIGIN=...,http://localhost:3848,http://127.0.0.1:3848
```

## Deploy (Vercel)

1. Create a GitHub repo for this folder (e.g. `viet-stay-admin`).
2. Import the repo in Vercel.
3. Env:
   - `NEXT_PUBLIC_API_URL=https://viet-stay-backend.onrender.com`
4. On Render backend, add the admin URL to `CORS_ORIGIN`, e.g.  
   `https://viet-stay-admin.vercel.app`
5. Keep admin private: this app already sends `robots: noindex`.

Do not commit `.env`.
