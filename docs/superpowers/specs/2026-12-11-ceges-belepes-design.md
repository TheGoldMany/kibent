# Céges beléptetés (B lépcső) – terv

## Cél és miért
A Kibent kkv-knak és startupoknak szól, hosszabb távon a cég „belépési pontja” lesz
(A irány: központi azonosítás más eszközökhöz, jelszókezelő). Most a B lépcső: a Kibentbe
való belépés legyen céges és biztonságos, és a dolgozók maguktól a cég csapatába kerüljenek.
Erre épül később a ticketkezelő és az A irány.

## Célok
1. Belépés Google és Microsoft fiókkal (Better Auth socialProviders), fiókösszekapcsolás
   azonos (igazolt) email címnél. Meghívó linkkel is működik (`next=/invite/<token>`).
2. Céges domain csapatonként:
   - csak admin állítja; csak a saját email címének domainje; ingyenes szolgáltatók tiltva;
     egy domain csak egy csapathoz tartozhat;
   - igazolt email címmel belépő/regisztráló, még nem tag felhasználó automatikusan taggá válik;
   - kapcsoló: „Csak céges címmel lehet tag” – ilyenkor más domainre nem küldhető meghívó,
     és más domainű meghívó nem fogadható el.
3. Kétlépcsős azonosítás (Better Auth twoFactor, TOTP + tartalékkódok):
   - bekapcsolás a Profil fülön QR-kóddal, jelszó megerősítéssel;
   - belépéskor jelszó után 6 jegyű kód (vagy tartalékkód);
   - admin kapcsoló: „Kötelező a kétlépcsős azonosítás” – a csapat oldalai helyett
     beállító képernyő, amíg nincs bekapcsolva. Google/Microsoft fiókkal (jelszó nélkül)
     belépők mentesek (a 2FA-t a szolgáltatójuk adja).

## Nem célok
Jelszókezelő, SSO más alkalmazásokba (OIDC provider), SAML, SCIM, DNS-es domain-igazolás.

## Anti-célok
- Bárki ne kerülhessen be egy cégbe azzal, hogy céges címet ír be igazolás nélkül.
- Hiányzó Google/Microsoft kulcsok ne törjék el a belépést (a gombok egyszerűen nem látszanak).

## Megközelítések
- **Better Auth beépített pluginjai (választott):** twoFactor + socialProviders, már a
  függőségek között, saját sémában tárol.
- Külső IdP (Auth0/Clerk/WorkOS): plusz költség, újabb migráció – elvetve.
- Saját TOTP implementáció: felesleges kockázat – elvetve.

## Döntések (az építő hívásai)
- Az email igazolás jelszavas regisztrációnál: az automatikus csatlakozás előtt emailes kóddal
  (meglévő emailOTP `email-verification` típus) igazoltatjuk a címet; amíg nincs igazolva,
  üres munkaterület + „Igazold a címed, és bekerülsz a(z) X csapatba” kártya.
- Adatbázis: 0007 migráció – `companies.email_domain` (unique, kisbetűs), `companies.domain_only`,
  `companies.require_2fa`; RPC `join_by_domain()` (security definer, a `better_auth."user"`
  igazolt email címe alapján) és `set_company_security(...)` adminnak.
  A twoFactor tábla és a `user.twoFactorEnabled` oszlop a better_auth sémában (bootstrap lépés).
- Kulcsok: `GOOGLE_CLIENT_ID/SECRET`, `MICROSOFT_CLIENT_ID/SECRET` (tenant: `common`).
