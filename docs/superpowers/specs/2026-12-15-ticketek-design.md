# Ticketek (belső + külső visszajelzés) és új menü – terv

## Cél
Kkv-k és startupok egy helyen kezeljék a csapat belső kéréseit/hibáit és az ügyfelek
visszajelzéseit. A menü maradjon egyszerű, és bírja a további modulokat.

## Döntések (a felhasználó jóváhagyta)
- Közös ticket-alap: cím, típus (Hiba/Kérés/Ötlet/Kérdés), prioritás, felelős, állapot
  (Új → Folyamatban → Válaszra vár → Megoldva), beszélgetés, admin/felelős belső megjegyzései.
- Láthatóság: admin mindent; tag a sajátját és a rá kiosztottakat.
- Belső beküldés az appban. Külső beküldés: nyilvános link (`/visszajelzes/<kód>`, beágyazható),
  belépés nélkül; az ügyfél saját linket kap emailben (`/jegy/<token>`), ott lát és válaszol.
  Bejövő email feldolgozás nincs. Spam: csapdamező + IP- és csapatszintű korlát.
- Menü: Naptár · Távollétek · Ticketek · Csapat (fent / mobilon alul), számlálókkal.
  Profilikon: Profil és beosztás · Naptár szinkron · Biztonság · Kijelentkezés.
- Kimarad: csatolmány, SLA/határidő, automatikus kiosztás.

## Az építő hívásai
- 0008 migráció: `tickets`, `ticket_messages` (event sorokkal a változásokhoz), `ticket_reads`;
  minden írás SECURITY DEFINER RPC-n át; a külső beküldés függvényei csak a tulajdonosé
  (`withSystem`).
- A „Csapat” menüpont mindenkinek látszik (tagnak: tagok listája, kilépés); a kezelés adminé.
- Számláló: olvasatlan, nem lezárt, másik fél által frissített ticketek.
- Értesítések emailben: új ticket → adminok; kiosztás → felelős; nyilvános válasz → a másik fél;
  ügyfél: visszaigazolás és minden csapatválasz a saját linkjével.
