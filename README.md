# Football bot — top-5 chempionat, Chempionlar ligasi, CS2, shaxmat va MMA

Telegram bot + Mini App: Angliya, Ispaniya, Italiya, Germaniya va Fransiya chempionatlari, UEFA Chempionlar ligasi, Yevropa ligasi, Konferensiyalar ligasi, AFC Chempionlar ligasi va UEFA Millatlar ligasi o'yinlari, natijalari va turnir jadvallari. Bot har bir o'yin haqida xabar yuboradi:

- ⏰ **boshlanishidan 1 soat oldin**; `API_FOOTBALL_KEY` bo'lsa, tarkiblar e'lon qilinishi bilan (odatda 20–60 daqiqa oldin) — 📋 asosiy tarkiblar, sxema va murabbiylar alohida xabarda
- 🟢 **o'yin boshlanganda**
- 🏁 **o'yin tugaganda** — yakuniy hisob bilan; `API_FOOTBALL_KEY` bo'lsa, har bir o'yin alohida xabarda: 1-taym hisobi, gollar (daqiqa, muallif, assistent), qizil kartochkalar, statistika (egalik, xG, zarbalar, burchaklar va h.k.) va eng yaxshi o'yinchi

Bir vaqtda boshlanadigan o'yinlar bitta xabarga jamlanadi (masalan, Bundesliganing 15:30 dagi 5 ta o'yini).

## Imkoniyatlar

- **Buyruqlar** — `/today`, `/tomorrow` (◀️ ▶️ tugmalari bilan boshqa kunlar), `/live` (jonli o'yinlar), `/results` (so'nggi 48 soat natijalari), `/table` (turnir jadvali), `/leagues`, `/teams`, `/settings`.
- **Sozlamalar** — qaysi chempionatlarni kuzatish, qaysi xabarlar kelishi (1 soat oldin / boshlanganda / tugaganda), xabarlar faqat sevimli jamoalar uchun.
- **Sevimli jamoalar** — ro'yxatlarda ⭐ bilan ajratiladi; botda `/teams`, ilovada jadvaldagi ⭐ orqali qo'shiladi.
- **Mini App** — pastki menyu: Futbol (O'yinlar | Jadval), CS2, Shaxmat, Janglar, Kino; sozlamalar — sarlavhadagi ⚙️ tugmasi. Kunlar bo'yicha o'yinlar (jonli hisob har 5 daqiqada, faqat ilova ekranda ochiq turganda yangilanadi), liga filtri, gerbli turnir jadvali, sozlamalar.
- **CS2** — `/cs`: kunlar bo'yicha o'yinlar, 🔴 jonli, 🏁 so'nggi natijalar, 🏆 turnirlar (guruh jadvali yoki pley-off o'rinlari, natijalar, keyingi o'yinlar). Sozlamalarda qaysi darajadagi turnirlar (S/A/B-tier) kuzatilishi tanlanadi. Xabarlar futbol bilan bir xil (1 soat oldin / boshlanganda — translyatsiya havolasi bilan / tugaganda — xaritalar natijasi bilan). Mini App'dagi **CS2** bo'limida: o'yinlar, turnirlar, turnir sahifasi (jadval + o'yinlar), o'yin sahifasi (xaritalar, translyatsiya) va jamoa statistikasi (g'alabalar va xaritalar foizi, seriya, forma, xaritalar bo'yicha, so'nggi va kelgusi o'yinlar); jamoa sahifasida ⭐ — sevimli CS2 jamoasi.
- **Shaxmat** — [Lichess](https://lichess.org/broadcast) translyatsiyalari (rasmiy bepul API, kalitsiz): elita turnirlar (tier 4–5) va 🇺🇿 oʻzbek shaxmatchilari qatnashayotgan istalgan turnir. `/chess` — faol turnirlar, jadval (ochko, reyting) va soʻnggi/jonli tur natijalari. Xabarlar: tur yakunlanganda — barcha partiyalar (12 tagacha doska + oʻzbeklar) va jadval; oʻzbek shaxmatchisi partiyasi tugashi bilan — alohida (gʻalaba/durang/magʻlubiyat). 2 daqiqada bir tekshiriladi; sozlamalarda alohida oʻchiriladi.
- **MMA va boks (UFC, PFL, Octagon, boks)** — `/mma` (yoki `/ufc`): kelgusi va soʻnggi turnirlar, jang kartasi (asosiy kard / dastlabki janglar, vazn toifasi, jangchi davlati va rekordi) va natijalar (gʻolib, usul: KO/TKO, Submission, hakamlar qarori; UFC'da raund va vaqt ham). Mini App'dagi **MMA** bo'limida — xuddi shu, UFC/Octagon filtri bilan; 🇺🇿 oʻzbek jangchilari ajratib koʻrsatiladi. Xabarlar: ⏰ 1 soat oldin (UFC — asosiy kard boshlanishidan) — asosiy kard va oʻzbek jangchilari; 🏁 turnir yakunlanganda — barcha natijalar; UFC'da har bir jang tugashi bilan — asosiy kard janglari va 🇺🇿 oʻzbek jangchilari ishtirokidagi istalgan jang (gʻalaba/magʻlubiyat sarlavhada). UFC, Octagon va "har bir jang" sozlamalarda alohida oʻchiriladi. 2 daqiqada bir tekshiriladi; birinchi ishga tushganda eski natijalar yuborilmaydi.
- **Yangiliklar** — har biri chiqishi bilan alohida xabarda (5 daqiqada bir tekshiriladi, rasmli havola bilan): ⚽️ futbol — [sports.uz](https://sports.uz) ("Futbol" bo'limi, kirill yozuvidan lotinga avtomatik o'giriladi), 🎮 CS2 — [dust2.us](https://www.dust2.us), ♟ shaxmat — sports.uz va [chess.com](https://www.chess.com/news) (inglizchadan Google Translate orqali o'zbekchaga; jamoa va xarita nomlari tarjima qilinmaydi). Tarjima norasmiy bepul endpoint orqali: ishlamasa, yangilik inglizcha ketadi. Sozlamalarda alohida yoqib-o'chiriladi. Birinchi ishga tushganda va 6 soatdan eski yangiliklar yuborilmaydi.
- **Boks** — `/boks` (Mini App'da **Janglar** bo'limi, "Boks" filtri): asosiy tashkilotlar (WBC, WBA, IBF, WBO, Ring) titul janglari, 🇺🇿 o'zbek bokschilari qatnashgan istalgan turnir va yirik platformada (DAZN, Sky, ESPN, Netflix…) ko'rsatiladigan turnirlar. Karta: asosiy va titul janglari (kamar nomi bilan), boshqa janglar; natija — g'olib, usul (KO, TKO, RTD, hakamlar qarori: bir ovozdan / ovozlar bo'linib / ko'pchilik ovozi), raund. Xabarlar: 1 soat oldin (asosiy jang), turnir natijalari va o'zbek bokschisi jangi natijasi alohida. Sozlamalarda alohida o'chiriladi.
- **Tarjima kinolar** — `/kino`: o'zbek tilidagi yangi kino, multfilm va seriallar — [asilmedia.org](https://asilmedia.org), [uzmovi.net](https://uzmovi.net), [uzfilms.tv](http://uzfilms.tv), [kinoxit.net](https://kinoxit.net) (10 daqiqada bir tekshiriladi). Har bir yangi kino — poster, nom, yil va qisqa mazmun bilan alohida xabarda, ostida "▶️ Ko'rish" tugmasi (saytdagi sahifasi). Bir kino bir necha saytda chiqsa — bitta xabar, har bir sayt uchun tugma. Treylerlar yuborilmaydi. Mini App'dagi **Kino** bo'limida — posterli ro'yxat, Kino/Serial/Multfilm filtri va har bir sayt uchun "▶ Ko'rish" tugmasi. Sozlamalarda kino/multfilmlar va seriallar alohida yoqiladi.
- **YouTube** — Mini App sozlamalarida kanal qo'shiladi (havola, `@handle` yoki kanaldagi istalgan video havolasi). Kanallarning RSS lentasi 10 daqiqada bir tekshiriladi (API kalit kerak emas); har bir yangi video — rasm, nom va "▶️ Ko'rish" tugmasi bilan. Kanal qo'shilganda eski videolar yuborilmaydi. Shorts standart o'chiq — sozlamalarda yoqiladi.
- **Davlat bayroqlari** — jamoa va o'yinchi nomlari yonida, bot xabarlari va Mini App'da: futbol (top-5 liga klublari — chempionat davlati, Chempionlar ligasi klublari — football-data.org'dan kuniga 1 ta so'rov bilan), CS2 (PandaScore'dagi jamoa davlati: `UA` → 🇺🇦), shaxmat (FIDE federatsiyasi: `GER` → 🇩🇪; bayrog'i yo'qlari, masalan `FID`, kod bilan), MMA (jangchi davlati).
- **Faqat siz uchun** — bot bitta egaga bog'langan (`OWNER_TELEGRAM_ID`). Boshqalarga bot "🔒 Bu shaxsiy bot" deb javob beradi, Mini App esa 403 qaytaradi. Bo'sh qoldirilsa, botga birinchi `/start` bosgan odam egasi bo'ladi.

## Ma'lumot manbai

[football-data.org](https://www.football-data.org) — bepul tarif top-5 chempionat va Chempionlar ligasini qamraydi (daqiqasiga 10 ta so'rov). Yevropa ligasi faqat pullik tarifda. [Ro'yxatdan o'ting](https://www.football-data.org/client/register), kalit emailga keladi → `FOOTBALL_DATA_TOKEN`.

Yevropa ligasi, Konferensiyalar ligasi, AFC Chempionlar ligasi (Neftchi, Paxtakor va boshqalar) va UEFA Millatlar ligasi (terma jamoalar) — [ESPN](https://www.espn.com/soccer/)'ning ochiq, norasmiy API'sidan, kalitsiz (football-data.org bepul tarifida yo'q). O'yinlar shu ligalar uchun alohida, oylik so'rov bilan olinadi (30 daqiqada bir, jonli o'yin bo'lsa — har daqiqada) va futbolning qolgan qismi bilan bir xil ishlaydi: xabarlar, `/today`, `/table` (AFC — Sharq va G'arb zonalari, Millatlar ligasi — A1…D2 guruhlari alohida), Mini App. Jamoalar football-data.org'dagi jamoalar bilan nomi bo'yicha moslashtiriladi (sevimlilar, gerb va davlat umumiy); mos kelmaganlari ESPN ma'lumoti bilan alohida saqlanadi. ESPN jamoa davlatini bermaydi — bayroq jamoaning uy o'yinlari stadioni davlatidan olinadi (uyini boshqa davlatda o'tkazadigan Eron klublari qo'lda belgilangan). Bu ligalar avvalgi foydalanuvchilarga bir marta yoqiladi, sozlamalarda o'chiriladi.

Boks — [Boxerbook](https://boxerbook.com/developers) ochiq API'si (kalitsiz, daqiqasiga 60 ta so'rov; ma'lumotlar ODbL litsenziyasida: "Contains data from Boxerbook, © QuadroM LLC, licensed under ODbL" — bot va ilovada manba ko'rsatiladi). Jadval (30 kun) va natijalar (14 kun) 30 daqiqa keshlanadi. Natijalar rasmiy manbadan tasdiqlanib kiritiladi, shuning uchun bir necha soat kechikishi mumkin (3 kungacha kutiladi). Jang ma'lumotida bokschi davlati yo'q: u bokschi kartasidan olinadi va keshlanadi; yangi bokschilar 2 daqiqada 30 tadan, fonda to'ldiriladi (birinchi ishga tushganda ~10–15 daqiqa davomida bayroqlar va o'zbek bokschilari asta-sekin paydo bo'ladi).

PFL ham ESPN'dan (UFC bilan bir xil: jonli natijalar, usul, raund). KSW'ni ESPN 2024-yil oxiridan yangilamaydi, rasmiy saytida ochiq ma'lumot yo'q — qo'shilmagan.

Tugagan o'yin tafsilotlari uchun — [API-Football](https://www.api-football.com) (ixtiyoriy, bepul tarif kuniga 100 ta so'rov) → `API_FOOTBALL_KEY`. O'yin u yerda boshlanish vaqti, hisob va jamoa nomlari bo'yicha topiladi (har tugagan o'yinga 1–2 ta so'rov; tarkiblar o'yindan 55 daqiqa oldindan har 10 daqiqada, topilguncha tekshiriladi; faqat sizga xabar ketadigan o'yinlar uchun). Topilmasa yoki limit tugasa, xabar oddiy hisob bilan ketadi.

CS2 uchun — [PandaScore](https://pandascore.co) (bepul tarif: o'yinlar, turnirlar, jadvallar; soatiga 1000 ta so'rov). [Ro'yxatdan o'ting](https://app.pandascore.co/signup), kalit dashboard'da → `PANDASCORE_TOKEN`. Bo'lmasa, CS2 bo'limi bo'sh qoladi, futbol odatdagidek ishlaydi. Bazaga faqat S/A/B-tier turnirlar o'yinlari yoziladi; CS2 o'yinlari ko'pincha kechikkani uchun "boshlandi" xabari faqat API statusi bo'yicha ketadi. Jamoa statistikasi uning so'nggi 30 ta o'yinidan hisoblanadi (30 daqiqa kesh), turnir jadvali 10 daqiqa keshlanadi. PandaScore bepul tarifi xarita nomi, raundlar va o'yinchilar statistikasini bermaydi: xarita nomlari va raundlar hisobi (masalan, `Mirage 16:14`) [bo3.gg](https://bo3.gg)'ning ochiq, norasmiy API'sidan olinadi — o'yin boshlanish vaqti va jamoa nomlari bo'yicha topiladi. Topilmasa yoki bo3.gg ishlamasa, xabar "1-xarita" ko'rinishida ketadi; `CS_MAP_NAMES=false` — butunlay o'chiradi. BO3/BO5 o'yinlarda har bir xarita boshlanganda (2-xaritadan: nomi, hisob, "hal qiluvchi xarita"; 1-xarita nomi "O'yin boshlandi" xabarida) va tugaganda ham xabar keladi — ikkalasi sozlamalarda alohida o'chiriladi.

MMA uchun kalit kerak emas. UFC va PFL — [ESPN](https://www.espn.com/mma/schedule/_/league/ufc)'ning ochiq, norasmiy API'si: mavsum kalendari (6 soat kesh), turnir kartasi (jonli turnirda — 1 daqiqa kesh) va har bir tugagan jang usuli (bir marta so'raladi). "Dana White's Contender Series" kiritilmaydi. Octagon — ligasining rasmiy sayti [octagonleague.com](https://octagonleague.com/events): turnirlar ro'yxati sayt JSON'idan, jang kartasi va natijalar turnir sahifasidan (HTML) olinadi; sayt tuzilishi o'zgarsa, karta bo'sh ko'rinadi. Octagon natijalarni saytga turnirdan bir necha kun (ba'zan 2 hafta) keyin kiritadi, shuning uchun "natijalar" xabari o'shanda keladi (30 kungacha kutiladi), har bir jang bo'yicha jonli xabar yo'q. Vaqt: Qozog'iston/O'zbekiston turnirlari UTC+5, Bishkek — UTC+6 deb hisoblanadi.

Server so'rovlarni tejaydi:
- har 30 daqiqada — 10 kunlik (2 kun oldin … 7 kun keyin) o'yinlar ro'yxati;
- o'yin ketayotganda yoki boshlanish arafasida — har daqiqada (natija va status uchun);
- turnir jadvallari 30 daqiqa keshlanadi.

"1 soat oldin" xabari bazadagi jadval bo'yicha ketadi, "boshlandi" va "tugadi" — API statusi o'zgarganda (status kechiksa, "boshlandi" jadval bo'yicha 3 daqiqadan keyin baribir yuboriladi).

## Lokal ishga tushirish

```bash
npm install
cp .env.example .env   # BOT_TOKEN va FOOTBALL_DATA_TOKEN'ni kiriting
npm run dev
```

`BOT_MODE=polling` bo'lgani uchun bot lokalda ham ishlaydi: Telegram'da botga `/start` yozing. Rejalashtiruvchi har daqiqada o'yinlarni yangilaydi va xabarlarni yuboradi.

Mini App faqat Telegram ichida ishlaydi (oddiy brauzerda "Faqat Telegram orqali" sahifasi chiqadi). Buning uchun HTTPS manzil kerak: deploy qiling yoki `ngrok http 3000` / `cloudflared tunnel` ishlating va manzilni `APP_URL`'ga yozing.

## Serverga chiqarish

### VPS (tavsiya etiladi)

`npm run build && npm start` — bot polling'da ishlaydi, xabarlar server ichida yuboriladi. `.env`:

```
BOT_TOKEN=...
FOOTBALL_DATA_TOKEN=...
APP_URL=https://sizning-domen.uz
BOT_SECRET=<tasodifiy-so'z>
OWNER_TELEGRAM_ID=<sizning-telegram-id>
BOT_MODE=polling
RUN_SCHEDULER=true
DATABASE_URL=file:local.db
```

So'ng brauzerda bir marta `https://sizning-domen.uz/api/bot/setup?secret=BOT_SECRET` ni oching — bot menyusiga "O'yinlar" tugmasi qo'yiladi.

### Vercel (serverless)

1. [Turso](https://turso.tech)'da baza yarating: `DATABASE_URL=libsql://...`, `DATABASE_AUTH_TOKEN=...`.
2. Muhit o'zgaruvchilari: yuqoridagilar + `BOT_MODE=webhook`, `RUN_SCHEDULER=false`.
3. Deploydan keyin `https://.../api/bot/setup?secret=BOT_SECRET` ni oching — webhook o'rnatiladi.
4. Xabarlar uchun [cron-job.org](https://cron-job.org)'da vazifa qo'shing: `https://.../api/cron?secret=BOT_SECRET`. Bepul tarifda CPU limiti tugamasligi uchun — **har 10 daqiqada** (xabarlar 0–10 daqiqa kechikadi); kerak bo'lmagan bo'limlarni `DISABLE` bilan o'chiring (`.env.example`ga qarang).

## Texnologiyalar

Next.js 16 (App Router), Tailwind CSS 4, Drizzle ORM + libSQL (SQLite / Turso). Vaqt O'zbekiston bo'yicha (UTC+5).
