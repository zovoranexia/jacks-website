# Translation review checklist

All ten non-English languages were machine-translated from `apps/storefront/src/messages/en.json`
(470 UI strings) and `packages/database/prisma/seed-data/i18n/en.json` (27 content strings), then
**validated structurally** (same keys, same `{placeholders}`, plural structure kept, no hidden characters).
Structure is verified; **wording is not** — nobody has had a native speaker read them yet.

**Please have a native speaker review each language before launch**, starting with the terms below
(the ones the translators themselves were least sure about). Edit the JSON file, then run
`pnpm --filter @jackstl/storefront test` to confirm nothing structural broke.

| Priority | Language | Files |
|---|---|---|
| 1 — official language, customer-facing | **Tetum** `tet` | `messages/tet.json` |
| 1 | **Portuguese** `pt` | `messages/pt.json` |
| 2 — low-resource, highest risk of unnatural phrasing | **Burmese** `my`, **Khmer** `km`, **Lao** `lo` | |
| 3 | Indonesian `id`, Malay `ms`, Filipino `tl`, Vietnamese `vi`, Thai `th` | |

## Terms to check, by language

**Tetum (tet)** — "most incredible" → *namkari liu* (headline, announcement, footer) · Home & Living → *SASÁN UMA-LARAN* ·
Rewards Club → *Klube Premiu* / *JACK'S PREMIU* · checkout → *Finaliza kompra* · sign in / out → *Tama* / *Sai* ·
pickup → *Foti* · payment slip → *komprovativu* · thanks → *Obrigada/u* · refund → *Restitui* · remove → *Hasai* ·
weekday names (*Tersa*, *Kuarta*, …).

**Portuguese (pt)** — Home & Living → *CASA E DECORAÇÃO* · pickup → *Levantamento* (Portugal usage — confirm it matches what
Timorese customers say) · points "reversed" → *Estornados* (may read as Brazilian) · reset link → *ligação* ·
password → *Palavra-passe* · featured → *Seleção em destaque*.

**Indonesian (id) / Malay (ms)** — "Checkout" left as a loanword in both · department store → *toserba* / *pasar raya serbaneka* ·
Rewards Club → *Klub Hadiah* / *Kelab Ganjaran* · municipality → *munisipalitas* / *munisipaliti* ·
hero headlines (*MAKIN BANYAK POIN, MAKIN SERU!* / *LAGI BANYAK MATA, LAGI SERONOK!*) · short labels *Sisa* / *Tinggal*, *Hemat* / *Jimat*.

**Filipino (tl)** — "most incredible" → *pinakakahanga-hangang* · nav *GANTIMPALA NG JACK'S*, *LALAKI / BABAE / BATA* ·
the mix of English loanwords (cart, checkout, slip, points, member, pick up) — confirm it matches how shoppers actually speak.

**Vietnamese (vi)** — department store → *Cửa hàng bách hóa* · Rewards → *ƯU ĐÃI JACK'S* · Home & Living → *NHÀ CỬA & ĐỜI SỐNG* ·
municipality → *thành phố/huyện* · *Thanh toán* is used for both "checkout" and "payment" · tracking number → *Mã vận đơn* · slip → *biên lai*.

**Thai (th)** — Rewards Club → *คลับสะสมคะแนน*, nav → *สิทธิพิเศษ Jack's* · municipality → *เทศบาล* ·
"Hello/Welcome back" use *คุณ{name}* · flash sale is the loanword *แฟลชเซล*.

**Burmese (my)** — cart *ဈေးခြင်းတောင်း* · checkout *ငွေရှင်းရန်* · slip *ငွေလွှဲပြေစာ* · member *အဖွဲ့ဝင်* · points *ပွိုင့်* ·
municipality *မြူနီစီပယ်* (a transliteration — a native term may be preferred) · Rewards Club *ဆုလာဘ်ကလပ်* ·
"incredible" *အံ့မခန်းဆုံး* · flash sale · Silver/Gold *ငွေ/ရွှေ*.

**Khmer (km)** — municipality → *ក្រុង* (more literally "city/town") · slip → *បង្កាន់ដៃ* (receipt) · order → *ការកម្មង់* ·
"Place order" uses "confirm order" wording (*បញ្ជាក់ការកម្មង់*) · Rewards Club → *ក្លឹបរង្វាន់ Jack's* · flash sale, tier names, hero copy.

**Lao (lo)** — municipality → *ເທດສະບານ* · slip → *ໃບໂອນເງິນ* · order → *ຄຳສັ່ງຊື້* · "Place order" uses "confirm order" wording
(*ຢືນຢັນຄຳສັ່ງຊື້*) · Rewards Club → *ສະໂມສອນລາງວັນ Jack's* · flash sale, tier names, hero copy.

## Also decide (applies to every language)

* Proper nouns are kept in Latin letters on purpose: *Jack's, Timor Plaza, Dili, Timor-Leste, BNCTL, Mosan, T-Pay*. In Thai, Burmese,
  Khmer and Lao that mixes scripts within one sentence. If you'd rather transliterate *Dili* / *Timor-Leste*, change the strings.
* Product titles/descriptions are **English-only** in the demo catalogue (they fall back to English). Real product copy is
  entered per language in the Backoffice (Phase 4).
* Category names, hero slides, announcement, tier names and store text *are* translated (from `seed-data/i18n`).
