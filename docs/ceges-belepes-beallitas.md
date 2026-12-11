# Belépés Google- és Microsoft-fiókkal – beállítás

Mindkettő ingyenes, kb. 10 perc. Amíg a kulcsok nincsenek megadva a Vercelben, a gombok
egyszerűen nem jelennek meg a belépő oldalon (semmi nem romlik el).

## Google

1. Nyisd meg: https://console.cloud.google.com → fent a projektválasztóban **Új projekt** → név: `Kibent`.
2. Bal menü: **API-k és szolgáltatások → OAuth-hozzájárulási képernyő** (Google Auth Platform):
   - Alkalmazás neve: `Kibent`, támogatási email: a te címed.
   - Közönség: **Külső** (External).
   - Fejlesztői kapcsolattartó email: a te címed → Mentés.
   - A **Közönség** oldalon nyomd meg a **Közzététel** (Publish app) gombot, különben csak a
     tesztfelhasználók tudnak belépni.
3. **Ügyfelek (Clients) → Ügyfél létrehozása**:
   - Alkalmazástípus: **Webes alkalmazás**, név: `Kibent`.
   - Engedélyezett JavaScript-források: `https://kibent.hu` és `https://www.kibent.hu`
   - Engedélyezett átirányítási URI-k (mindkettőt add hozzá):
     `https://kibent.hu/api/auth/callback/google` és `https://www.kibent.hu/api/auth/callback/google`
   - **Létrehozás** → megkapod az **ügyfél-azonosítót** és az **ügyfél titkos kulcsát**.
4. Vercel → kibent projekt → **Settings → Environment Variables** (Production):
   - `GOOGLE_CLIENT_ID` = ügyfél-azonosító
   - `GOOGLE_CLIENT_SECRET` = titkos kulcs

## Microsoft (Outlook, Microsoft 365, Teams)

1. Nyisd meg: https://entra.microsoft.com → **Alkalmazások → Alkalmazásregisztrációk → Új regisztráció**.
   (Ha nincs céges Microsoft-fiókod, egy ingyenes személyes Microsoft-fiókkal is regisztrálhatsz.)
2. Kitöltés:
   - Név: `Kibent`.
   - Támogatott fióktípusok: **Bármely szervezeti címtárban lévő fiókok és személyes Microsoft-fiókok**.
   - Átirányítási URI: platform **Web**, cím: `https://kibent.hu/api/auth/callback/microsoft`
   - **Regisztrálás**, majd a **Hitelesítés** (Authentication) oldalon add hozzá a másodikat is:
     `https://www.kibent.hu/api/auth/callback/microsoft`
3. Az áttekintő oldalról másold ki az **Alkalmazás (ügyfél) azonosítóját**.
4. **Tanúsítványok és titkos kódok → Új titkos ügyfélkód** → lejárat: 24 hónap → **Hozzáadás**,
   majd másold ki az **Érték** oszlopot (csak most látszik).
5. Vercel → **Environment Variables** (Production):
   - `MICROSOFT_CLIENT_ID` = alkalmazás (ügyfél) azonosító
   - `MICROSOFT_CLIENT_SECRET` = a titkos kód értéke
   - `MICROSOFT_TENANT_ID`: hagyd üresen (= `common`). Ha csak a saját cégedből engedsz be,
     ide a címtár (bérlő) azonosítója kerül.
6. A titkos kód lejárata előtt (24 hónap) készíts újat, és cseréld le a Vercelben.

## Utána

Vercel → **Deployments** → a legutóbbi → **Redeploy**, hogy az új változók érvénybe lépjenek.
A belépő oldalon megjelenik a „Folytatás Google-fiókkal” és a „Folytatás Microsoft-fiókkal” gomb.

## Jó tudni

- Ha valaki korábban jelszóval regisztrált ugyanazzal a címmel, a Google/Microsoft belépés csak akkor
  kapcsolódik a fiókjához, ha előbb igazolta az email címét (Biztonság oldal). Ez véd az ellen, hogy
  valaki más nevében előre regisztráljon.
- A Microsoft csak akkor jelzi „igazoltnak” az email címet, ha a céges címtár ezt megadja. Ha egy
  Microsoft-fiókkal belépő kolléga nem kerül be automatikusan a domain alapján, igazolja a címét a
  Biztonság oldalon, vagy küldj neki meghívót.
