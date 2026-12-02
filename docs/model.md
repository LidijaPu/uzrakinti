# MongoDB duomenų modelis

MongoDB yra pagrindinė (operacinė) duomenų bazė ir **tiesos šaltinis**. Redis, ElasticSearch ir ClickHouse
laiko tik išvestinius ar laikinus duomenis (žr. skyrių „Kitos duomenų bazės“).
Validatoriai (`$jsonSchema`) ir indeksai kode: `backend/app/init_db.py`.

## Diagrama

Įdėti (embedded) objektai pavaizduoti atskirais blokais su ryšiu „embeds“. Fiziškai jie yra
tėvinio dokumento dalis, o ne atskiros kolekcijos.

```mermaid
erDiagram
  LOCATIONS ||--|{ ROOMS : "locationId"
  ROOMS ||--o{ ROOMS_HINTS : "embeds (hints[])"
  USERS ||--o{ USERS_ACHIEVEMENTS : "embeds (achievements[])"
  TEAMS ||--|{ TEAMS_MEMBERS : "embeds (members[])"
  USERS ||--o{ TEAMS_MEMBERS : "userId"
  TEAMS ||--o{ TEAM_INVITATIONS : "teamId"
  USERS ||--o{ TEAM_INVITATIONS : "userId, invitedBy"
  ROOMS ||--o{ BOOKINGS : "roomId"
  USERS ||--o{ BOOKINGS : "bookedBy"
  TEAMS |o--o{ BOOKINGS : "teamId"
  PROMO_CODES |o--o{ BOOKINGS : "promoCode"
  VOUCHERS |o--o{ BOOKINGS : "payment.voucherCode"
  BOOKINGS ||--o| GAME_SESSIONS : "bookingId UNIQUE"
  USERS ||--o{ GAME_SESSIONS : "gameMasterId"
  GAME_SESSIONS ||--o{ GAME_HINTS_USED : "embeds (hintsUsed[])"
  BOOKINGS ||--o{ REVIEWS : "bookingId"
  USERS ||--o{ REVIEWS : "userId"
  ROOMS ||--o{ REVIEWS : "roomId"
  USERS |o--o{ VOUCHERS : "purchasedBy"

  USERS {
    ObjectId _id PK
    string type "player|gameMaster|manager|admin"
    string email "UNIQUE"
    string passwordHash
    string firstName
    string lastName
    int birthYear "1900-2030"
    object stats "games, escapes, rooms[] (Computed)"
    array achievements "embeds"
    date createdAt
  }
  USERS_ACHIEVEMENTS {
    string code
    string title
    date earnedAt
  }
  LOCATIONS {
    ObjectId _id PK
    string name
    string city "INDEX"
    string address
    object geo "GeoJSON Point, 2dsphere"
  }
  ROOMS {
    ObjectId _id PK
    ObjectId locationId FK
    string slug "UNIQUE"
    string name
    string theme
    string description
    int difficulty "1-5"
    int minPlayers
    int maxPlayers "<=12"
    int durationMin
    int ageLimit
    double pricePerPlayer
    array tags
    array slotTimes "HH:MM"
    array hints "embeds"
    object rating "avg, count (Computed)"
    bool isActive "soft delete"
  }
  ROOMS_HINTS {
    string hintId
    int order
    string text
    int penaltySec
  }
  TEAMS {
    ObjectId _id PK
    string name "UNIQUE"
    ObjectId captainId FK
    array members "embeds, max 10"
    date createdAt
  }
  TEAMS_MEMBERS {
    ObjectId userId FK "multikey INDEX"
    string role "captain|member"
    date joinedAt
  }
  TEAM_INVITATIONS {
    ObjectId _id PK
    ObjectId teamId FK
    ObjectId userId FK
    ObjectId invitedBy FK
    string status "pending|accepted|declined"
    date createdAt
  }
  BOOKINGS {
    ObjectId _id PK
    ObjectId roomId FK
    ObjectId locationId FK "Extended reference"
    ObjectId teamId FK "nullable"
    ObjectId bookedBy FK
    date startAt
    date endAt
    int playersCount
    string status "confirmed|completed|cancelled|noShow"
    bool active "UNIQUE(roomId,startAt) kai true"
    double totalPrice
    string promoCode "nullable"
    object payment "method, amount, voucherCode, voucherAmount, paidAt"
    date createdAt
  }
  GAME_SESSIONS {
    ObjectId _id PK
    ObjectId bookingId FK "UNIQUE"
    ObjectId roomId FK
    ObjectId teamId FK "nullable"
    ObjectId gameMasterId FK
    date startedAt
    date finishedAt
    bool escaped
    int timeSec
    int penaltySec
    int finalTimeSec
    array hintsUsed "embeds"
  }
  GAME_HINTS_USED {
    string hintId
    int atSec
  }
  REVIEWS {
    ObjectId _id PK
    ObjectId roomId FK
    ObjectId bookingId FK
    ObjectId userId FK
    int rating "1-5"
    string text
    date createdAt
  }
  PROMO_CODES {
    ObjectId _id PK
    string code "UNIQUE"
    int discountPct "1-100"
    date validFrom
    date validTo
    int maxUses
    int usedCount ">=0"
  }
  VOUCHERS {
    ObjectId _id PK
    string code "UNIQUE"
    double value
    double remaining ">=0"
    date expiresAt
    ObjectId purchasedBy FK
  }
```

## Indeksai

| Kolekcija | Indeksas | Tipas | Kam reikalingas |
|---|---|---|---|
| `users` | `{email: 1}` | unique | prisijungimas; tas pats el. paštas neregistruojamas dukart |
| `locations` | `{geo: "2dsphere"}` | geo | artimiausi filialai |
| `locations` | `{city: 1}` | | filtras pagal miestą |
| `rooms` | `{slug: 1}` | unique | kambario puslapis `/rooms/{slug}` |
| `rooms` | `{locationId: 1, isActive: 1}` | | filialo aktyvūs kambariai |
| `teams` | `{name: 1}` | unique | komandos pavadinimas unikalus |
| `teams` | `{"members.userId": 1}` | multikey | „Mano komandos“ |
| `team_invitations` | `{teamId: 1, userId: 1}`, kai `status = "pending"` | unique, partial | negalima to paties žmogaus kviesti dukart, kol kvietimas laukia; atmetus galima kviesti vėl |
| `bookings` | `{roomId: 1, startAt: 1}`, kai `active = true` | unique, partial | **pagrindinė garantija**: tas pats kambario laikas neparduodamas dukart; atšaukus (`active=false`) laikas atsilaisvina |
| `bookings` | `{bookedBy: 1, startAt: -1}` | | „Mano rezervacijos“ (ESR: lygybė → rikiavimas) |
| `bookings` | `{locationId: 1, startAt: 1}` | | vedėjo panelė, filialo dienos rezervacijos |
| `game_sessions` | `{bookingId: 1}` | unique | vienai rezervacijai – vienas žaidimas |
| `game_sessions` | `{roomId: 1, escaped: 1, finalTimeSec: 1}` | | kambario rekordai (ESR) |
| `reviews` | `{bookingId: 1, userId: 1}` | unique | atsiliepimas tik 1 kartą už žaidimą |
| `reviews` | `{roomId: 1, createdAt: -1}` | | naujausi kambario atsiliepimai |
| `promo_codes`, `vouchers` | `{code: 1}` | unique | kodo paieška, unikalumas |

## Pagrindimas: kas įdėta, kas nuoroda

**Įdėta (embed)**, nes duomenys skaitomi kartu su tėvu, jų nedaug ir jie be tėvo neturi prasmės:
- `rooms.hints[]`: kambario užuominų yra keletas. Vedėjas jas gauna kartu su kambariu, o redaguojamos jos irgi kartu.
- `teams.members[]`: komandoje daugiausia 10 narių (riba validatoriuje), todėl masyvas neauga be ribų.
  Kad būtų galima rasti „mano komandas“, ant `members.userId` yra multikey indeksas.
- `game_sessions.hintsUsed[]`: per vieną žaidimą išsiunčiama tik kelios užuominos.
- `users.achievements[]`: pasiekimų sąrašas baigtinis. Pasiekimas suteikiamas atomiškai, tik vieną kartą:
  `update_one({"achievements.code": {$ne: code}}, {$push: ...})`.
- `bookings.payment`: santykis 1:1, todėl mokėjimas visada skaitomas kartu su rezervacija.

**Nuoroda (reference)**, kai įrašų daugėja be ribų, ryšys N:M arba objektas keičiamas atskirai:
- `bookings` yra atskira kolekcija. Kiekvienas kambarys per metus turi tūkstančius rezervacijų,
  todėl įdėtos jos pasiektų 16 MB dokumento ribą. Be to, rezervacijos ieškomos keliais
  skirtingais pjūviais: pagal vartotoją, filialą ir dieną.
- `game_sessions`, `reviews` irgi kaupiasi laikui bėgant ir turi savo gyvavimo ciklą.
- `team_invitations` turi būsenų mašiną (`pending → accepted | declined`), o vienas vartotojas gali gauti
  kvietimų iš daug komandų.
- Žaidėjai ↔ komandos yra N:M ryšys: žaidėjas gali būti keliose komandose.

**Naudoti šablonai:**
- *Computed*: `rooms.rating {avg, count}` perskaičiuojamas rašant atsiliepimą (atominis update su pipeline), o
  `users.stats` didinamas baigus žaidimą (`$inc`, `$addToSet`). Todėl kambarių sąraše ir profilyje nereikia agregacijų.
- *Extended reference*: `bookings.locationId` nukopijuotas iš kambario. Taip filialo dienos rezervacijos
  randamos be `$lookup`.
- *Polymorphic*: viena `users` kolekcija visoms rolėms, kurios atskiriamos lauku `type`.
- *Soft delete*: kambarys išjungiamas `isActive=false`, todėl jo rezervacijų ir rekordų istorija lieka.

## Vientisumas

MongoDB garantuoja atomiškumą vieno dokumento ribose. Todėl visur, kur invariantas apima kelis dokumentus,
jį užtikrina **unikalus indeksas** arba **transakcija**, o ne „pirma patikrink, tada rašyk“:
- Dviguba rezervacija neįmanoma dėl dalinio unikalaus indekso `uniq_active_slot`. Antrasis įrašas gauna
  `DuplicateKeyError`, o API grąžina 409. Redis `SET NX` užlaikymas yra tik patogumas vartotojui.
- Rezervacijos patvirtinimas (nuolaidos kodo `usedCount++`, kupono likučio mažinimas ir rezervacijos įrašas)
  vyksta vienoje **multi-document transakcijoje**, todėl įvyksta viskas arba nieko. Tam MongoDB paleista kaip
  replica set (`--replSet rs0`, žr. `docker-compose.yml`).

Plačiau: [`vientisumas.md`](vientisumas.md).

## Kitos duomenų bazės

| DB | Struktūra | Kaip duomenys patenka |
|---|---|---|
| **ElasticSearch** | indeksas `rooms`: `name`, `description`, `tags` su `lithuanian` analizatoriumi; `name.suggest` (`search_as_you_type`) autocomplete'ui; `theme`, `city` kaip `keyword` filtrams ir facets; `location` kaip `geo_point` | sinchroniškai iš API kiekvieną kartą sukūrus ar redagavus kambarį ar filialą (`services/search_sync.py`); visiškas atstatymas – `POST /admin/reindex` |
| **ClickHouse** | lentelė `events (ts, eventType, userId, roomId, locationId, bookingId, sessionId, value, meta)`, `MergeTree`, `PARTITION BY toYYYYMM(ts)`, `ORDER BY (eventType, locationId, ts)` | `events.log_event()` kiekviename veiksme (peržiūra, paieška, užlaikymas, rezervacija, žaidimas, užuomina…); ataskaitos – `routers/reports.py` |
| **Redis** | žr. [`redis-keys.md`](redis-keys.md) | sesijos, cache, užlaikymai, rekordų ZSET, gyva žaidimo būsena, Pub/Sub |
