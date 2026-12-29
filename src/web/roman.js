/* Korean place names in Latin letters, for the English page (Revised Romanization) */
const INITIALS = "g kk n d tt r m b pp s ss  j jj ch k t p h".split(" "),
  VOWELS = "a ae ya yae eo e yeo ye o wa wae oe yo u wo we wi yu eu ui i".split(" "),
  // each final consonant: its sound, then what stays and what moves on before a vowel
  FINALS =
    " |k,,g|k,,kk|k,k,s|n,,n|n,n,j|n,,n|t,,d|l,,r|k,l,g|m,l,m|l,l,b|l,l,s|l,l,t|p,l,p|l,,r|m,,m|p,,b|p,p,s|t,,s|t,,ss|ng,ng,|t,,j|t,,ch|k,,k|t,,t|p,,p|t,,"
      .split("|")
      .map(s => s.trim().split(",")),
  NASAL = { k: "ng", t: "n", p: "m" };

/** One word, with the sound changes between syllables: 별내 → byeollae */
function spell(word) {
  const codes = [...word].map(c => c.charCodeAt(0) - 0xac00);
  let out = "",
    carried = null;
  codes.forEach((code, i) => {
    const next = codes[i + 1],
      [sound, stays, moves] = FINALS[code % 28];
    out += carried ?? INITIALS[Math.floor(code / 588)];
    out += VOWELS[Math.floor((code % 588) / 28)];
    carried = null;
    if (next == null || !sound) return (out += sound);
    const initial = INITIALS[Math.floor(next / 588)],
      beforeI = Math.floor((next % 588) / 28) === 20;
    if (!initial) {
      out += stays;
      carried = (beforeI && { d: "j", t: "ch" }[moves]) || moves;
    } else if (initial === "r") {
      out += sound === "n" ? "l" : (NASAL[sound] ?? sound);
      carried = sound === "n" || sound === "l" ? "l" : "n";
    } else if (initial === "n" || initial === "m") {
      out += NASAL[sound] ?? sound;
      if (sound === "l" && initial === "n") carried = "l";
    } else out += sound;
  });
  return out;
}
const spelled = s => {
  const latin = s.replace("헤이리", "Heyri").replace(/[가-힣]+/g, spell);
  return latin.charAt(0).toUpperCase() + latin.slice(1);
};

const UNITS = { 시: "si", 군: "gun", 구: "gu", 읍: "eup", 면: "myeon", 리: "ri" },
  ROADS = { 대로: "daero", 로: "ro", 길: "gil" };

/** 조안면 → Joan-myeon, 북한강로89번길 → Bukhangang-ro 89beon-gil */
function addressPart(s) {
  if (s.at(-1) in UNITS) return `${spelled(s.slice(0, -1))}-${UNITS[s.at(-1)]}`;
  return s
    .replace(
      /(\d*)(번안?)?(대로|로|길)(?=\d|$)/g,
      (_, n, beon = "", kind) => `${n && " " + n}${spell(beon)}-${ROADS[kind]} `,
    )
    .trim()
    .split(/\s+/)
    .map(spelled)
    .join(" ");
}

/** An address in the page's language: 남양주시 다산로 767 → 767 Dasan-ro, Namyangju-si.
    A line never breaks after a hyphen */
function addressName(s) {
  if (korean()) return s;
  const [, place, number] = s.replace(/ (\d+번길)/, "$1").match(/^(.*?)(?: (\d[\d-]*))?$/),
    parts = place.split(" ").map(addressPart).reverse();
  return ((number ? number + " " : "") + parts.join(", ")).replace(/-/g, "-\u2060");
}

/** Foreign words and common nouns that are unreadable when spelled out */
const KNOWN = {
  한국민속촌: "Korean Folk Village",
  제3땅굴: "Third Tunnel",
  에버랜드: "Everland",
  팜랜드: "Farmland",
  아쿠아플라넷: "Aqua Planet",
  아트밸리: "Art Valley",
  허브아일랜드: "Herb Island",
  퍼스트가든: "First Garden",
  레일파크: "Rail Park",
  에델바이스: "Edelweiss",
  스위스: "Swiss",
  프로방스: "Provence",
  아세안: "ASEAN",
  킨텍스: "KINTEX",
  올림픽: "Olympic",
  아시아드: "Asiad",
  하이패스: "Hi-Pass",
  테마파크: "Theme Park",
  랜드: "Land",
  예술마을: "Art Village",
  마을: "Village",
  국립: "National",
  시립: "City",
  군립: "County",
  어린이: "Children's",
  자연휴양림: "Recreation Forest",
  수목원: "Arboretum",
  식물원: "Botanical Garden",
  박물관: "Museum",
  미술관: "Art Museum",
  유적지: "Historic Site",
  호수공원: "Lake Park",
  공원: "Park",
  저수지: "Reservoir",
  폭포: "Falls",
  IC: "IC",
};
const KNOWN_WORDS = new RegExp(Object.keys(KNOWN).join("|"), "g");

/** A landmark in the page's language: 고삼저수지 → Gosam Reservoir */
function landmarkName(name, type) {
  if (korean()) return name;
  return (type === "station" ? name.replace(/역$/, " Station") : name)
    .replace("·", " · ")
    .replace(KNOWN_WORDS, w => ` ${KNOWN[w]} `)
    .trim()
    .split(/\s+/)
    .map(spelled)
    .join(" ")
    .replace(" · ", "–");
}
