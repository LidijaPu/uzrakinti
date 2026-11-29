# Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

Backend turi veikti adresu `http://localhost:8000` (CORS jau leidžia `localhost:5173`).
Kitą API adresą galima nurodyti faile `frontend/.env.local`:

```
VITE_API_URL=http://localhost:8000
```

Demo paskyros (slaptažodis `demo123`): `zaidejas@uzrakinti.lt` (žaidėja), `gm@uzrakinti.lt` (vedėjas),
`admin@uzrakinti.lt` (administratorius). Endpoint'ų aprašas – `docs/frontend.md` ir Swagger `http://localhost:8000/docs`.
