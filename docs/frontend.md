# Frontend'ui: puslapiai ir API

Backend: `http://localhost:8000`, Swagger: `http://localhost:8000/docs` – ten kiekvieno endpoint'o laukai ir pavyzdžiai.
CORS leidžia `http://localhost:5173` (Vite dev serveris).

## Bendros taisyklės

**Prisijungimas.** `POST /auth/login` `{email, password}` → `{token, user: {userId, type, firstName}}`.
Token'ą laikyti `localStorage`, kiekvienam užklausimui pridėti antraštę:
```js
headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" }
```
`user.type` – rolė: `player`, `gameMaster`, `manager`, `admin`. Pagal ją rodyti meniu punktus.
Atsijungimas: `POST /auth/logout`. Sesija galioja 24 h; gavus **401** – nukreipti į prisijungimą.

**Klaidos.** Visos klaidos grąžina `{"detail": "tekstas lietuviškai"}` – galima rodyti tiesiai vartotojui.
Svarbiausi kodai: 401 neprisijungęs, 403 neturi teisių, 404 nerasta, 409 konfliktas (užimta, jau padaryta).

**Datos.** Siunčiamos ir gaunamos kaip ISO tekstas be laiko juostos: `"2026-12-05T19:00:00"` (Vilniaus laikas).

**Analitika.** `GET /rooms/{slug}` ir `GET /search/rooms` priima neprivalomą `userId` parametrą – jį perduoti,
kai vartotojas prisijungęs, kitaip jo peržiūros nepateks į konversijos piltuvėlio ataskaitą.

**Demo paskyros** (slaptažodis `demo123`): `admin@`, `vadovas@`, `gm@`, `zaidejas@`, `draugas@uzrakinti.lt`.

---

## 1. Pradžia / paieška (visi)
| Ką rodyti | Endpoint |
|---|---|
| Paieškos laukas su pasiūlymais rašant | `GET /search/suggest?q=sia` (kviesti po ~300 ms nuo paskutinio klavišo) |
| Rezultatai su filtrais | `GET /search/rooms?q=&city=&players=&difficulty=&userId=` |
| Filtrų reikšmės su kiekiais (facets) | ateina tame pačiame atsakyme (`facets`) |
| Miestų / filialų sąrašas | `GET /locations` |

Paieška toleruoja klaidas: „siabo kambarys“ randa siaubo kambarius – gera demo vieta.

## 2. Kambario puslapis (visi)
| Ką rodyti | Endpoint |
|---|---|
| Aprašymas, kaina, sudėtingumas, reitingas | `GET /rooms/{slug}?userId=` |
| Laikų kalendorius pasirinktai dienai | `GET /rooms/{roomId}/availability?day=2026-12-05` |
| TOP 10 | `GET /leaderboards/rooms/{roomId}?n=10` |
| Atsiliepimai | `GET /rooms/{roomId}/reviews?limit=20` |

Laiko `status`: `free` (galima spausti), `held` (kažkas ką tik užlaikė – rodyti pilkai), `booked`, `past`.

## 3. Užsakymas (žaidėjas)
1. `POST /bookings/hold` `{roomId, startAt, playersCount, teamId?}` → `{heldUntilSec: 600}`.
   Rodyti **atgalinį laikmatį 10:00**. Jei **409** – laikas ką tik užimtas, grįžti į kalendorių.
2. Neprivalomai: `POST /promo/validate` `{code}` → `{discountPct}` (parodyti nuolaidą),
   `GET /vouchers/{code}` → `{remaining}` (kupono likutis).
3. `POST /bookings/confirm` `{roomId, startAt, promoCode?, voucherCode?}` →
   `{id, basePrice, totalPrice, paidByVoucher, toPayByCard}`.
   Jei klaida dėl kodo (400) – užlaikymas lieka, galima bandyti be kodo.

Demo kodai: `RUDUO20`, `STUDENTAS`, kuponas `DOVANA-2026`.
**Demo triukas:** du naršyklės langai (skirtingi vartotojai) bando užimti tą patį laiką – vienas gauna laikmatį, kitas 409.

## 4. Mano paskyra (žaidėjas)
| Ką rodyti | Endpoint |
|---|---|
| Profilis + statistika (žaidimai, pabėgimai, kambariai) | `GET /me/profile` |
| Pasiekimai (ženkliukai) | `GET /me/achievements` |
| Mano rezervacijos (+ atšaukti) | `GET /bookings/mine`, `POST /bookings/{id}/cancel` |
| Atsiliepimas po žaidimo (tik `status: completed`) | `POST /reviews` `{bookingId, rating 1–5, text}` |
| „Atsisiųsti mano duomenis“ mygtukas | `GET /me/export` (grąžina JSON failą – atsisiųsti kaip blob) |

## 5. Komandos (žaidėjas)
| Veiksmas | Endpoint |
|---|---|
| Mano komandos su nariais | `GET /teams/mine` |
| Sukurti | `POST /teams` `{name}` |
| Pakviesti (tik kapitonas) | `POST /teams/{id}/invites` `{email}` |
| Man skirti kvietimai | `GET /invites/mine` |
| Priimti / atmesti | `POST /invites/{id}/accept`, `POST /invites/{id}/decline` |
| Pašalinti narį / išeiti | `DELETE /teams/{id}/members/{userId}` |

## 6. Vedėjo panelė (gameMaster)
1. `GET /games/today?locationId=` – šiandienos rezervacijos. Jei yra `sessionId` – žaidimas jau pradėtas.
2. „Pradėti“ → `POST /games/start` `{bookingId}` → `{sessionId, durationSec}`.
3. `GET /games/{sessionId}` → `live` (praėjęs laikas, užuominos, bauda) ir `hints` sąrašas su `sent: true/false`.
   Kiekvienai užuominai – mygtukas → `POST /games/{sessionId}/hints` `{hintId}`.
4. „Pabėgo“ / „Nepabėgo“ → `POST /games/{sessionId}/finish` `{escaped: true|false}`
   → rezultatas ir naujai gauti pasiekimai.
5. Šalia – nuoroda „Atidaryti kambario ekraną“: `http://localhost:8000/screen/{roomId}`.

## 7. Kambario ekranas
**Jau padarytas backend'e:** `http://localhost:8000/screen/{roomId}` (didelis laikmatis + užuominos).
Jei norite savo versijos React'e – WebSocket:
```js
const ws = new WebSocket(`ws://localhost:8000/ws/rooms/${roomId}`);
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  // m.type: "state" (prisijungus vykstant žaidimui: elapsedSec, durationSec)
  //         "started" (durationSec) | "hint" (text, penaltySec) | "finished" (escaped, finalTimeSec)
};
```

## 8. Rekordai (visi)
`GET /leaderboards/month/202612`, `GET /leaderboards/no-hints`, `GET /leaderboards/rooms/{roomId}` – lentelės / skirtukai.

## 9. Ataskaitos (manager, admin)
Visos priima `date_from`, `date_to` (`2026-01-01`). Grafikams – Recharts.
| Ataskaita | Endpoint | Grafikas |
|---|---|---|
| Pajamos | `/reports/revenue?granularity=day|week|month` | linijinis |
| Užimtumas (diena × valanda) | `/reports/occupancy?location_id=` | heatmap |
| Pabėgimo % pagal kambarį | `/reports/escape-rate` | stulpelinis |
| Užuominos | `/reports/hints?room_id=` | stulpelinis |
| Konversijos piltuvėlis | `/reports/funnel` | piltuvėlis / horizontalūs stulpeliai |
| Lojalumas | `/reports/loyalty` | stulpelinis |
| Amžiaus grupės | `/reports/age-groups` | stulpelinis |
| Paieškos frazės | `/reports/searches?limit=15` | lentelė |

Ataskaitos cache'uojamos Redis'e 10 min. – demo metu galima parodyti, kad antras atidarymas akimirksniu.

## 10. Administravimas (admin, manager) – neprivaloma frontend'e
Galima palikti tik Swagger'yje: `POST/PATCH/DELETE /admin/rooms`, `POST/PATCH /admin/locations`, `POST /admin/reindex`.

---

**Prioritetas, jei trūks laiko:** 1 → 2 → 3 → 6 → 9 (tai demo scenarijus). 4, 5, 8 – jei liks laiko, 10 – nebūtina.
