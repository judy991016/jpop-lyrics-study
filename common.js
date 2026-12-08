// =====================================================================
// J-Pop Lyrics Study 공통 기능
// 여러 화면(학습, 곡 가져오기, 타이밍 기록, 단어 편집, 내 단어장)이 함께 쓰는 함수 모음
// =====================================================================

const $ = id => document.getElementById(id);

// ---------------------------------------------------------------------
// 1. 글자 처리
// ---------------------------------------------------------------------

// HTML에 넣기 전에 특수문자 바꾸기 (외부에서 받은 가사를 안전하게 표시)
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// 가타카나 → 히라가나 (サクラ → さくら)
function toHiragana(str) {
  return str.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

const hasKanji = s => /[一-龯々]/.test(s);
const isKana = c => /[ぁ-ゖァ-ヶー]/.test(c);

// 후리가나 붙이기: 한자 부분에만 읽기를 붙이고 앞뒤 히라가나(送り仮名)는 뺀다
//   見上げ / みあげ  →  <ruby>見上<rt>みあ</rt></ruby>げ
function makeRuby(surface, reading) {
  if (!hasKanji(surface) || !reading) return esc(surface);
  let s = surface, r = reading, head = "", tail = "";
  while (s.length > 1 && isKana(s[0]) && toHiragana(s[0]) === r[0]) {
    head += s[0]; s = s.slice(1); r = r.slice(1);
  }
  while (s.length > 1 && isKana(s[s.length - 1]) && toHiragana(s[s.length - 1]) === r[r.length - 1]) {
    tail = s[s.length - 1] + tail; s = s.slice(0, -1); r = r.slice(0, -1);
  }
  // 가운데에도 히라가나가 있으면(走り出 / はしりだ) 한자 덩어리마다 따로 읽기를 붙인다
  const parts = s.match(/[一-龯々]+|[^一-龯々]+/g);
  if (parts.length > 1) {
    const re = new RegExp("^" + parts.map(p => hasKanji(p) ? "(.+?)" : "(" + toHiragana(p).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")").join("") + "$");
    const m = r.match(re);
    if (m) return esc(head) + parts.map((p, i) => hasKanji(p) ? `<ruby>${esc(p)}<rt>${esc(m[i + 1])}</rt></ruby>` : esc(p)).join("") + esc(tail);
  }
  return `${esc(head)}<ruby>${esc(s)}<rt>${esc(r)}</rt></ruby>${esc(tail)}`;
}

// 초 → "1:05"
function fmt(sec, decimals = 0) {
  sec = Math.max(0, sec);
  const m = Math.floor(sec / 60);
  const s = decimals ? (sec % 60).toFixed(decimals).padStart(3 + decimals, "0")
                     : String(Math.floor(sec % 60)).padStart(2, "0");
  return m + ":" + s;
}

// ---------------------------------------------------------------------
// 2. 형태소 분석 (kuromoji.js)
// ---------------------------------------------------------------------

// 품사 이름 (な형용사는 형태소 분석기에서 '명사(형용동사 어간)'로 나와서 따로 처리)
const posName = w => w.pos === "名詞" && w.detail === "形容動詞語幹" ? "な형용사" : (POS[w.pos] || w.pos);
const POS = {
  "名詞": "명사", "動詞": "동사", "形容詞": "형용사", "副詞": "부사",
  "助詞": "조사", "助動詞": "조동사", "連体詞": "연체사",
  "接続詞": "접속사", "感動詞": "감탄사", "記号": "기호", "接頭詞": "접두사", "フィラー": "감탄"
};

// 조사 뜻 (단어 풀이 표에 문법 설명으로 보여줌. 단어장·번역 대상은 아님)
const PARTICLES = {
  "は": "~은/는 (주제)", "が": "~이/가 (주어) / ~지만", "を": "~을/를 (목적)", "に": "~에 / ~에게 / ~하러",
  "で": "~에서 / ~로", "と": "~와/과 / ~라고 / ~하면", "も": "~도", "の": "~의 / ~것", "へ": "~(으)로",
  "から": "~부터 / ~니까", "まで": "~까지", "より": "~보다", "けど": "~지만", "けれど": "~지만", "のに": "~인데도",
  "ね": "~네 / ~지 (동의)", "よ": "~야 / ~요 (강조)", "な": "~구나 / ~하지 마", "か": "~까? / ~인지",
  "かな": "~일까", "っけ": "~였던가", "って": "~라는 / ~래 (인용)", "なんて": "~따위 / ~라니", "かも": "~일지도", "だけ": "~만",
  "しか": "~밖에", "さえ": "~조차", "ばかり": "~만 / ~뿐", "ほど": "~만큼", "くらい": "~정도", "ぐらい": "~정도",
  "ながら": "~하면서", "たり": "~하거나", "ば": "~하면", "て": "~하고 / ~해서", "ちゃ": "~하면 (なくちゃ: ~해야 해)",
  "し": "~하고 (나열)", "もの": "~인걸", "もん": "~인걸", "わ": "~야 / ~네", "ぞ": "~다 (강조)", "ぜ": "~자 / ~다",
  "さ": "~말이야", "でも": "~라도 / ~해도", "こそ": "~야말로", "など": "~등", "や": "~랑", "ので": "~라서", "とか": "~라든가",
  "ても": "~해도", "ずつ": "~씩", "かしら": "~일까 (여성어)"
};
// '~인 거야'의 ん/の (名詞 非自立): 부정의 ん과 다름
const NOUN_GRAMMAR = { "ん": "~인 거야 (설명·강조)", "の": "~인 거야 / ~것", "こと": "~것 / ~일", "もの": "~것 / ~법이지", "よう": "~처럼 / ~듯", "そう": "~할 것 같다 (추측)" };

// 노래 가사에서 특별하게 읽는 경우가 많은 말 (원래 읽기도 맞을 수 있어서 자동으로 바꾸지 않고 제안만)
const LYRIC_READINGS = {
  "宇宙": "そら", "運命": "さだめ", "本気": "まじ", "地球": "ほし", "未来": "あした", "永遠": "とわ",
  "瞬間": "とき", "時間": "とき", "理由": "わけ", "現在": "いま", "生命": "いのち", "明日": "あす",
  "故郷": "ふるさと", "季節": "とき", "本当": "ほんと", "旋律": "めろでぃ", "友達": "とも"
};

// 활용형 이름 (동사·형용사가 어떤 모양으로 바뀌었는지)
const FORM = {
  "連用形": "연용형", "連用タ接続": "연용형(た·て 앞)", "連用テ接続": "연용형(て 앞)", "未然形": "미연형(ない·れる·せる 앞)",
  "未然ウ接続": "의지형(う 앞)", "仮定形": "가정형(ば 앞)", "命令ｅ": "명령형", "命令ｒｏ": "명령형", "命令ｉ": "명령형",
  "体言接続": "명사 앞", "ガル接続": "がる 앞"
};

// 자주 나오는 조동사·보조 표현의 뜻 (단어장에 없을 때 기본으로 보여줌)
const GRAMMAR = {
  "た": "~했다 (과거)", "だ": "~이다", "です": "~입니다", "ます": "~합니다 (정중)",
  "ない": "~하지 않다 (부정)", "ぬ": "~하지 않다 (부정)", "ん": "~하지 않다 (부정)",
  "う": "~하자 (의지·추측)", "よう": "~하자 / ~처럼", "たい": "~하고 싶다",
  "れる": "수동(~받다·~되다) / 가능(~할 수 있다)", "られる": "수동(~받다·~되다) / 가능(~할 수 있다)",
  "せる": "사역(~하게 하다)", "させる": "사역(~하게 하다)", "らしい": "~인 것 같다",
  "そう": "~할 것 같다 (추측)", "てる": "~하고 있다", "いる": "있다 / ~하고 있다",
  "なきゃ": "~해야 해", "なくちゃ": "~해야 해", "じゃう": "~해 버리다", "とく": "~해 두다",
  "まい": "~하지 않겠다", "ず": "~하지 않고", "べき": "~해야 한다",
  // 활용된 모양 (조동사가 바뀐 꼴)
  "たら": "~하면 / ~했더니", "だろ": "~겠지 (추측)", "でしょ": "~이죠 / ~겠죠", "ましょ": "~합시다",
  "なかっ": "~하지 않았", "なく": "~하지 않고 / ~하지 않게", "なけれ": "~하지 않으(면)", "まし": "~했습니다(정중)",
  "ませ": "~하지 않습니다(정중)", "たく": "~하고 싶지", "たかっ": "~하고 싶었", "だっ": "~이었", "でし": "~이었습니다",
  // 구어체
  "じゃん": "~잖아", "く": "~해 가다 (ていく의 줄임)", "ちゃっ": "~해 버렸", "じゃっ": "~해 버렸",
  "しまう": "~해 버리다", "くれる": "~해 주다", "あげる": "주다 / ~해 주다", "もらう": "받다",
  "みる": "~해 보다", "おく": "~해 두다", "いく": "~해 가다", "くる": "~해 오다", "ちゃう": "~해 버리다"
};

let _tokenizer = null;
function loadTokenizer() {
  if (_tokenizer) return Promise.resolve(_tokenizer);
  return new Promise((ok, fail) => {
    kuromoji.builder({ dicPath: "dict/" }).build((err, t) => {
      if (err) fail(err); else { _tokenizer = t; ok(t); }
    });
  });
}

// 가사 한 줄 → 단어 목록 [{surface, reading, pos, base}]
// 노래 가사에서 형태소 분석기가 자주 틀리게 읽는 말 → 가사에서 흔히 쓰는 읽기
const READING_FIX = {
  "今日": "きょう", "明日": "あした", "昨日": "きのう", "春風": "はるかぜ", "私": "わたし",
  "大人": "おとな", "一人": "ひとり", "二人": "ふたり", "一日": "いちにち", "日々": "ひび",
  "今宵": "こよい", "何処": "どこ", "何故": "なぜ", "貴方": "あなた", "貴女": "あなた",
  "此処": "ここ", "其処": "そこ", "一番": "いちばん", "身体": "からだ", "故郷": "ふるさと",
  "一緒": "いっしょ", "今朝": "けさ", "今年": "ことし", "風": "かぜ",
  "心": "こころ", "唄": "うた",
  "上手": "じょうず", "下手": "へた", "真っ直ぐ": "まっすぐ", "眼差し": "まなざし"
};

// 내가 직접 고친 읽기 (모든 곡에 적용, 브라우저에 저장)
const KEY_READ = "jls.readings";
let _myReadings = null;
const myReadings = () => (_myReadings = _myReadings || readStore(KEY_READ, {}));
function setMyReading(surface, reading) {
  const r = myReadings();
  if (reading) r[surface] = reading; else delete r[surface];
  writeStore(KEY_READ, r);
}

function analyze(tokenizer, text) {
  const words = tokenizer.tokenize(text).map(tk => ({
    surface: tk.surface_form,
    // 읽기 순서: 내가 고친 읽기 → 가사용 보정표 → 형태소 분석기
    reading: myReadings()[tk.surface_form] || READING_FIX[tk.surface_form] ||
             (tk.reading ? toHiragana(tk.reading) : tk.surface_form),
    fixed: !!(myReadings()[tk.surface_form] || READING_FIX[tk.surface_form]),
    pos: tk.pos,
    detail: tk.pos_detail_1,          // 非自立 = 앞말에 붙어서 쓰는 보조 표현 (てみる의 みる 등)
    form: tk.conjugated_form,         // 활용형 (連用形, 未然形 …)
    base: tk.basic_form === "*" ? tk.surface_form : tk.basic_form
  }));
  // 조사 は·へ·を는 글자와 발음이 다름 (wa·e·o)
  words.forEach(w => { if (w.pos === "助詞" && PARTICLE_SAY[w.surface]) w.say = PARTICLE_SAY[w.surface][0]; });
  fixPurpose(tokenizer, words);
  fixHomograph(words);
  markVoice(words);
  return mergeNominal(words);
}

// 수동·가능(れる/られる), 사역(せる/させる), 사역수동(せられる)을 찾아 앞 동사에 설명을 붙인다
//   呼ば + れ + た → 수동 / 歌わ + せる → 사역 / 行か + せ + られる → 사역수동
function markVoice(words) {
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.pos !== "動詞" || w.detail === "接尾") continue;
    const tail = [];
    for (let j = i + 1; j < words.length && words[j].pos === "動詞" && words[j].detail === "接尾"; j++) tail.push(words[j].base);
    const caus = tail.some(b => b === "せる" || b === "させる");
    const pass = tail.some(b => b === "れる" || b === "られる");
    if (caus && pass) w.voice = "사역수동: (억지로) ~하게 되다";
    else if (caus) w.voice = "사역: ~하게 하다";
    else if (pass) w.voice = "수동: ~받다·~되다 / 가능: ~할 수 있다";
  }
}

// 같은 한자 다른 동사: 雨が降り(降る, 내리다) ↔ 電車を降り(降りる, 내리다/하차) — 앞 명사로 판단
const FALL_THINGS = /^(雨|雪|雨粒|花びら|星|涙|灰|雷|光|霧雨|小雨|粉雪|桜)$/;
function fixHomograph(words) {
  words.forEach((w, i) => {
    if (w.base !== "降りる") return;
    const before = words.slice(Math.max(0, i - 3), i).map(x => x.surface);
    if (before.some(x => FALL_THINGS.test(x))) { w.base = "降る"; if (w.form === "連用形" && w.surface === "降り") w.reading = "ふり"; }
  });
}

// 「遊びに行く」처럼 [동사 연용형] + に + [가다/오다 등] 은 '~하러 가다'라는 뜻.
// 형태소 분석기가 遊び를 명사(놀이)로 잘라 버리는 경우가 있어서 동사(遊ぶ 놀다)로 바로잡는다.
const MOTION = new Set(["行く", "いく", "来る", "くる", "出かける", "帰る", "戻る", "向かう", "走る", "急ぐ"]);
function fixPurpose(tokenizer, words) {
  for (let i = 0; i + 2 < words.length; i++) {
    const w = words[i], ni = words[i + 1], go = words[i + 2];
    if (ni.surface !== "に" || ni.pos !== "助詞" || go.pos !== "動詞" || !MOTION.has(go.base)) continue;
    if (w.pos === "名詞" && hasKanji(w.surface)) {
      // '遊び' + 'ます'를 분석해서 동사로 읽히면 동사 연용형이 맞음 (買い物 같은 진짜 명사는 동사로 안 읽힘)
      const v = tokenizer.tokenize(w.surface + "ます")[0];
      if (v && v.pos === "動詞" && v.surface_form === w.surface) {
        w.pos = "動詞"; w.base = v.basic_form; w.form = "連用形";
      }
    }
    if (w.pos === "動詞" && w.form === "連用形") w.purpose = true;   // '~하러' 표시
  }
}

// 형용사 + さ/み/げ → 명사: 強 + さ → 強さ(강함), 悲し + み → 悲しみ(슬픔), 静か + さ → 静かさ(고요함)
const NOMINAL = { "さ": "명사 (~함, 정도)", "み": "명사 (~함, 느낌)", "げ": "な형용사 (~한 듯한)" };
function mergeNominal(words) {
  const out = [];
  for (const w of words) {
    const prev = out[out.length - 1];
    const adj = prev && ((prev.pos === "形容詞" && prev.form === "ガル接続") || (prev.pos === "名詞" && prev.detail === "形容動詞語幹"));
    if (adj && w.pos === "名詞" && w.detail === "接尾" && NOMINAL[w.surface]) {
      out[out.length - 1] = { ...prev, surface: prev.surface + w.surface, reading: prev.reading + w.reading,
        base: prev.surface + w.surface, pos: "名詞", detail: w.surface === "げ" ? "形容動詞語幹" : "一般", form: "*",
        nominal: [prev.base, w.surface] };
      continue;
    }
    out.push(w);
  }
  return out;
}

const PARTICLE_SAY = { "は": ["わ", "wa(와)"], "へ": ["え", "e(에)"], "を": ["お", "o(오)"] };

// 2. 복합동사: 走り + 出す → 走り出す(뛰기 시작하다)처럼 동사 두 개가 붙은 말은 사전에 있으면 한 단어로 합친다
//    (후리가나는 그대로 두고, 단어 풀이 표와 단어장에서만 합침)
function mergeCompounds(words, dict = _dictData) {
  if (!dict) return words;
  const out = [];
  for (const w of words) {
    const prev = out[out.length - 1];
    if (prev && prev.pos === "動詞" && prev.form === "連用形" && w.pos === "動詞" && !w.purpose) {
      const base = prev.surface + w.base;
      if (dict.k[base] || dict.r[base]) {
        out[out.length - 1] = { ...w, surface: prev.surface + w.surface, reading: prev.reading + w.reading,
          base, detail: "自立", fixed: prev.fixed || w.fixed, compound: [prev.base, w.base] };
        continue;
      }
    }
    out.push(w);
  }
  return out;
}

// 1. 여러 단어로 이루어진 문법 표현: 한 줄 전체에서 찾아서 덩어리째 설명
const PATTERNS = [
  [/かも(しれ|知れ)(ない|ません|ねぇ|ねえ|ん)/, "かもしれない", "~일지도 몰라"],
  [/なければ(なら|いけ)ない|なきゃ(いけ|なら|だめ|ダメ)|なくちゃ(いけ|なら|だめ|ダメ)?|ないと(いけ|だめ|ダメ)/, "なければならない", "~해야 해"],
  [/[てで](しま|しまっ)|ちゃう|ちゃっ|じゃう|じゃっ/, "てしまう", "~해 버리다 (완료·아쉬움)"],
  [/ように(する|して|した|しよう)/, "ようにする", "~하도록 하다"],
  [/ように(なる|なっ|なれ)/, "ようになる", "~하게 되다 (변화)"],
  [/ことが(でき|出来)/, "ことができる", "~할 수 있다"],
  [/[てで]ほしい|[てで]欲しい/, "てほしい", "~해 줬으면 해"],
  [/[てで]も(いい|良い|いー|構わ)/, "てもいい", "~해도 돼"],
  [/[てで]は(いけ|だめ|ダメ)|ちゃ(いけ|だめ|ダメ)|じゃ(いけ|だめ|ダメ)/, "てはいけない", "~하면 안 돼"],
  [/たことが(ある|あっ|ない)|だことが(ある|あっ|ない)/, "たことがある", "~한 적이 있다(없다)"],
  [/しか[^、。 ]{0,4}?(ない|なかっ|ねぇ|ません)/, "しか~ない", "~밖에 ~않다 (그것뿐)"],
  [/わけ(じゃ|では)ない|訳(じゃ|では)ない/, "わけじゃない", "~인 건 아니야"],
  [/[てで](くれ|くれる|くれた)/, "てくれる", "(남이 나에게) ~해 주다"],
  [/[てで](あげ|あげる)/, "てあげる", "(내가 남에게) ~해 주다"],
  [/[てで](もら|もらう|もらっ)/, "てもらう", "(남에게) ~해 받다 = 남이 ~해 주다"],
  [/[てで](み|みる|みた|みよう)(?![えせ])/, "てみる", "(시험 삼아) ~해 보다"],
  [/(と|って)(思う|思っ|思え|おもう|おもっ)/, "と思う", "~라고 생각해"],
  [/ないで(?![しすせ])/, "ないで", "~하지 말고 / ~하지 마"],
  [/(?<!さ)(よう|みたい)(な|に)(?!ら)/, "ような・みたいな", "~같은 / ~처럼"],
  [/[たっ]ばかり/, "たばかり", "막 ~했다"],
  [/[てで](いく|いけ|いっ|行く|行け|行っ)/, "ていく", "~해 가다 (앞으로 계속)"],
  [/て(くる|きた|きて)|[てで](来る|来た|来て)/, "てくる", "~해 오다 (지금까지 / 다가옴)"],
  [/ばいい(のに)?/, "ばいい", "~하면 돼 / ~하면 좋을 텐데"],
  [/たら(いい|良い)/, "たらいい", "~하면 좋을 텐데"],
  [/(ふり|振り)を(する|し|して|した)/, "ふりをする", "~하는 척하다"],
  [/つもり/, "つもりだ", "~할 생각이다"],
  [/(はず|わけ|訳)(が|は)?(ない|なかっ|ねぇ)/, "はず・わけがない", "~일 리가 없다"],
  [/はず(だ|です|でしょ)/, "はずだ", "분명 ~일 것이다"],
  [/ために/, "ために", "~을 위해 / ~때문에"],
  [/せいで/, "せいで", "~탓에"],
  [/おかげで/, "おかげで", "~덕분에"],
  [/うちに/, "うちに", "~하는 동안에"],
  [/気が(する|し)/, "気がする", "~한 느낌이 들다"],
  [/気に(なる|なっ|なら)/, "気になる", "신경 쓰이다"],
  [/気に(する|し|せ)/, "気にする", "신경 쓰다"],
  [/方が(いい|良い)/, "方がいい", "~하는 편이 낫다"],
  [/たびに|度に/, "たびに", "~할 때마다"],
  [/まま/, "まま", "~한 채로"],
  [/(?<![とでう])ても(?!う)/, "ても", "~해도 / ~하더라도"]
];
function findPatterns(text) {
  const seen = new Set();
  return PATTERNS.filter(([re, name]) => re.test(text) && !seen.has(name) && seen.add(name))
                 .filter(([re, name], k, arr) => !(name === "ても" && arr.some(x => x[1] === "てもいい")))
                 .map(([re, name, ko]) => ({ jp: text.match(re)[0], name, ko }));
}

// 5. 자동사·타동사 (사전 정보)
function transOf(dict, base, reading) {
  const k = dict.k[base];
  if (k) { const hit = (reading && k.find(([r]) => r.split(",").includes(reading))) || k[0]; return hit[2] || ""; }
  return (dict.t || {})[base] || "";
}
const TRANS_KO = { i: "자동사", t: "타동사", it: "자동사·타동사" };

// 4. 같은 한자, 다른 읽기: 사전에서 자동으로 찾으면 강(強い)→こわい 같은 드문 읽기까지 나와서,
//    가사에서 실제로 헷갈리는 말만 직접 골라 둠 (기본형 → 가능한 읽기들)
const ALT_MAP = {
  "何": ["なに", "なん"], "方": ["ほう", "かた"], "空": ["そら", "から"], "後": ["あと", "うしろ", "のち"],
  "間": ["あいだ", "ま"], "上": ["うえ", "かみ"], "中": ["なか", "じゅう"], "角": ["かど", "つの"], "生": ["なま", "せい"],
  "家": ["いえ", "うち"], "背": ["せ", "せい"], "色": ["いろ", "しき"], "人気": ["にんき", "ひとけ"], "一日": ["いちにち", "ついたち"],
  "今日": ["きょう", "こんにち"], "上手": ["じょうず", "うわて"], "最中": ["さいちゅう", "もなか"], "紅葉": ["もみじ", "こうよう"],
  "風車": ["かざぐるま", "ふうしゃ"], "永久": ["えいきゅう", "とわ"], "日本": ["にほん", "にっぽん"],
  "開く": ["ひらく", "あく"], "行く": ["いく", "ゆく"], "抱く": ["だく", "いだく"], "描く": ["かく", "えがく"],
  "辛い": ["からい", "つらい"], "寂しい": ["さびしい", "さみしい"], "止める": ["とめる", "やめる"], "空く": ["あく", "すく"],
  "怒る": ["おこる", "いかる"], "汚れる": ["よごれる", "けがれる"], "弾く": ["ひく", "はじく"], "解く": ["とく", "ほどく"],
  "被る": ["かぶる", "こうむる"], "退く": ["しりぞく", "どく"], "閉じる": ["とじる"], "閉める": ["しめる"], "下る": ["くだる", "さがる"]
};
const kanaTail = x => (x.match(/[\u3041-\u3096ー]+$/) || [""])[0];
function altReadings(dict, w, baseReading) {
  const list = ALT_MAP[w.base];
  if (!list || !hasKanji(w.surface)) return [];
  const bt = kanaTail(w.base), st = kanaTail(w.surface);
  return list.filter(r => r !== baseReading && r.endsWith(bt))
    .map(r => [r.slice(0, r.length - bt.length) + st, lookupEn(dict, w.base, r)])   // 開く(あく) → 開い(あい)
    .filter(([r]) => r !== w.reading);
}

// =====================================================================
// 용언(동사·형용사)의 활용을 한 덩어리로 묶기
//   知ら + なかっ + た  →  知らなかった = 知る + 부정 + 과거  ("몰랐다")
//   일본어는 어간 뒤에 조동사·보조동사가 줄줄이 붙어서 뜻이 바뀌므로, 조각마다 뜻을 보여주면
//   전체 뜻을 알기 어렵다. 그래서 용언 하나와 그 뒤에 붙은 활용 부분을 묶고, 단계별 문법 이름을 붙인다.
// =====================================================================
// 조동사(기본형 기준) → 문법 이름
const AUX_STEP = {
  "ない": "부정 (~지 않다)", "ぬ": "부정 (~지 않다)", "ん": "부정 (~지 않다)", "ず": "부정 (~지 않고)",
  "まい": "부정 의지·추측 (~하지 않겠다)", "た": "과거·완료 (~했다)", "ます": "정중 (~ㅂ니다)",
  "たい": "희망 (~하고 싶다)", "たがる": "희망 (~하고 싶어하다)", "れる": "수동·가능 (~되다 / ~할 수 있다)",
  "られる": "수동·가능 (~되다 / ~할 수 있다)", "せる": "사역 (~하게 하다)", "させる": "사역 (~하게 하다)",
  "う": "의지·권유 (~하자 / ~해야지)", "よう": "의지·권유 (~하자)", "らしい": "추측 (~인 것 같다)",
  "そうだ": "양태 (~할 것 같다)", "そう": "양태 (~할 것 같다)", "です": "정중 (~입니다)",
  "じゃう": "완료·아쉬움 (~해 버리다)", "ちゃう": "완료·아쉬움 (~해 버리다)", "べし": "당연 (~해야 한다)",
  "みたい": "추량 (~인 것 같다)", "じゃん": "확인 (~잖아)", "やがる": "비하 (~하고 자빠지다)"
};
// 보조동사·보조형용사(앞 동사의 て형 뒤에 붙음) → 문법 이름
const AUX_VERB_STEP = {
  "いる": "진행·상태 (~하고 있다)", "てる": "진행·상태 (~하고 있다)", "でる": "진행·상태 (~하고 있다)",
  "しまう": "완료·아쉬움 (~해 버리다)", "ちまう": "완료 (~해 버리다)", "みる": "시도 (~해 보다)",
  "おく": "준비 (~해 두다)", "とく": "준비 (~해 두다)", "どく": "준비 (~해 두다)", "いく": "진행 (~해 가다)",
  "く": "진행 (~해 가다)", "くる": "변화·접근 (~해 오다)", "くれる": "수혜 (~해 주다)", "あげる": "수혜 (~해 주다)",
  "やる": "수혜 (~해 주다)", "もらう": "수혜 (~해 받다)", "いただく": "수혜 (~해 받다, 겸양)",
  "ある": "결과 상태 (~되어 있다)", "ほしい": "요청 (~해 줬으면 하다)", "欲しい": "요청 (~해 줬으면 하다)",
  "すぎる": "과도 (너무 ~하다)", "過ぎる": "과도 (너무 ~하다)", "出す": "시작 (~하기 시작하다)",
  "始める": "시작 (~하기 시작하다)", "続ける": "계속 (계속 ~하다)", "合う": "서로 (서로 ~하다)",
  "がる": "느낌 표현 (~해하다)", "ない": "부정 (~지 않다)", "やすい": "쉬움 (~하기 쉽다)", "にくい": "어려움 (~하기 어렵다)",
  "なさる": "존경 (~하시다)", "なる": "변화 (~하게 되다)",
  "ちゃう": "완료·아쉬움 (~해 버리다)", "じゃう": "완료·아쉬움 (~해 버리다)"
};
// 접속조사(활용 끝에 붙는 연결) → 문법 이름
const CONJ_STEP = {
  "て": "て형 (~하고 / ~해서)", "で": "て형 (~하고 / ~해서)", "ば": "가정 (~하면)", "たり": "나열 (~하기도 하고)",
  "だり": "나열 (~하기도 하고)", "ても": "양보 (~해도)", "でも": "양보 (~해도)", "ちゃ": "가정 (~하면 / ~해서는)",
  "じゃ": "가정 (~하면 / ~해서는)", "ながら": "동시 (~하면서)", "つつ": "동시 (~하면서)", "たって": "양보 (~해도)",
  "ったって": "양보 (~해도)", "とも": "양보 (~하더라도)", "ねば": "가정 (~하지 않으면)"
};
const FORM_STEP = { "命令ｅ": "명령 (~해!)", "命令ｒｏ": "명령 (~해!)", "命令ｙｏ": "명령 (~해!)", "命令ｉ": "명령 (~해!)" };

const isHead = w => w.pos === "動詞" && w.detail !== "非自立" && w.detail !== "接尾" ||
                    w.pos === "形容詞" && w.detail !== "非自立" && w.detail !== "接尾" ||
                    w.pos === "名詞" && w.detail === "形容動詞語幹";

// 한 토큰이 앞 용언의 활용 부분인지와, 그 문법 이름
function stepOf(w, prev) {
  if (w.pos === "助動詞" && (w.surface === "たら" || w.surface === "だら")) return "가정·완료 (~하면 / ~했더니)";
  if (w.pos === "助動詞" && w.base === "ない" && /仮定縮約/.test(w.form || "")) return "의무 (~해야 해)";   // なきゃ
  if (w.pos === "助動詞" && w.base === "だ" && w.form === "体言接続") return "명사 수식 (~한)";            // 綺麗な
  // ~そう(양태)·~よう·~みたい: 형태소 분석기는 명사로 잘라서 따로 처리
  if (w.pos === "名詞" && w.surface === "そう" && prev && (prev.pos === "動詞" || prev.pos === "形容詞" || prev.detail === "形容動詞語幹"))
    return "양태 (~할 것 같다)";
  if (w.pos === "助詞" && (w.surface === "じゃ" || w.surface === "では") && prev && prev.detail === "形容動詞語幹") return "-";
  if (w.pos === "助詞" && w.surface === "に" && prev && prev.detail === "形容動詞語幹") return "부사형 (~하게)";
  if (w.pos === "助動詞") {
    if (w.base === "だ" && w.form === "仮定形") return "가정 (~라면)";                  // 会えるなら
    if (w.base === "だ" && prev && prev.pos === "動詞" && /連用タ接続/.test(prev.form || "")) return "과거·완료 (~했다)";   // 読んだ의 だ = た
    if (w.base === "だ" && prev && prev.pos === "動詞") return null;
    if (w.base === "だ") return prev && prev.pos === "名詞" ? "단정 (~이다)" : null;
    if (w.base === "ない" && prev && prev.pos === "名詞") return "부정 (~지 않다)";
    return AUX_STEP[w.base] || AUX_STEP[w.surface] || (GRAMMAR[w.surface] ? GRAMMAR[w.surface] : null);
  }
  if ((w.pos === "動詞" || w.pos === "形容詞") && (w.detail === "非自立" || w.detail === "接尾"))
    return AUX_VERB_STEP[w.base] || (w.base === "れる" || w.base === "られる" ? AUX_STEP[w.base] : null) ||
           (w.base === "せる" || w.base === "させる" ? AUX_STEP[w.base] : null);
  if (w.pos === "形容詞" && w.base === "ない" && prev && (prev.pos === "形容詞" || prev.pos === "助詞")) return "부정 (~지 않다)";
  if (w.pos === "助詞" && ["接続助詞", "並立助詞"].includes(w.detail)) return CONJ_STEP[w.surface] || null;
  return null;
}

// 가능동사: 会える → 会う + 가능, 見れる(ら抜き) → 見る + 가능
const E2U = { "え": "う", "け": "く", "げ": "ぐ", "せ": "す", "て": "つ", "ね": "ぬ", "べ": "ぶ", "め": "む", "れ": "る" };
function potentialRoot(dict, w) {
  if (w.pos !== "動詞" || !w.base.endsWith("る") || !dict) return null;
  const has = b => !!(dict.k[b] || dict.r[b]);
  const stem = w.base.slice(0, -2), e = w.base.slice(-2, -1);
  if (w.base.endsWith("れる") && stem && has(stem + "る") && !has(w.base)) return stem + "る";     // 見れる → 見る
  if (E2U[e] && stem && hasKanji(stem) && has(stem + E2U[e])) {
    const root = stem + E2U[e];
    if (!has(w.base) || /be able|can /.test(lookupEn(dict, w.base))) return root;                   // 会える → 会う
  }
  return null;
}

// words → 활용 덩어리로 묶은 목록. 덩어리는 head 토큰에 { surface: 전체, steps: [...], parts: [...] } 로 붙음
function groupConjugation(words, dict = _dictData) {
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!isHead(w)) { out.push(w); continue; }
    const g = { ...w, parts: [w], steps: [] };
    const pot = potentialRoot(dict, w);
    if (pot) { g.potential = pot; g.steps.push("가능 (~할 수 있다)"); }
    if (FORM_STEP[w.form]) g.steps.push(FORM_STEP[w.form]);
    let j = i + 1;
    const take = (n, step) => { g.parts.push(n); if (step && step !== "-") g.steps.push(step); };
    for (; j < words.length; j++) {
      const n = words[j], nx = words[j + 1], step = stepOf(n, words[j - 1]);
      if (!step) break;
      // ちゃ·じゃ + う = ちゃう·じゃう (~해 버리다)
      if ((n.surface === "ちゃ" || n.surface === "じゃ") && nx && nx.surface === "う") { take(n, "완료·아쉬움 (~해 버리다)"); take(nx); j++; continue; }
      // て + も = ても (~해도)
      if ((n.surface === "て" || n.surface === "で") && n.pos === "助詞" && nx && nx.surface === "も" && nx.pos === "助詞") {
        take(n, "양보 (~해도)"); take(nx); j++; continue;
      }
      // ず + に = ずに (~하지 않고)
      if (n.surface === "ず" && nx && nx.surface === "に") { take(n, "부정 (~하지 않고)"); take(nx); j++; continue; }
      take(n, step);
      if (FORM_STEP[n.form]) g.steps.push(FORM_STEP[n.form]);
      if (n.voice) g.voice = g.voice || n.voice;
    }
    // ~なければならない / ~なくちゃ / ~ないと(いけない) = 의무,  ~ちゃいけない / ~てはだめ = 금지
    const rest = words.slice(j, j + 3).map(x => x.surface).join("");
    const end = g.parts.map(x => x.surface).join("");
    const m = rest.match(/^(いけない|いけません|いけなかった|ならない|なりません|ならん|ねぇ|ない|だめ|ダメ)/);
    const neg = /(な(く|けれ|きゃ)|ない(と)?)/.test(end.slice(w.surface.length)) ;
    if (/(ば|ちゃ|じゃ|ては|では|と)$/.test(end) && m && (neg || /(ちゃ|じゃ|ては|では)$/.test(end))) {
      let n = 0, acc = "";
      while (acc.length < m[0].length) acc += words[j + n++].surface;
      for (let k = 0; k < n; k++) g.parts.push(words[j + k]);
      j += n;
      const keep = g.steps.filter(x => !/^(부정|가정|변화|의무|양보|て형)/.test(x));
      g.steps = [...keep, neg ? "의무 (~해야 한다)" : "금지 (~하면 안 된다)"];
    } else if (/な(きゃ|くちゃ|くては)$/.test(end)) {
      g.steps = [...g.steps.filter(x => !/^(부정|가정|의무)/.test(x)), "의무 (~해야 해)"];
    }
    // 형용사 연용형 단독(強く) = 부사형
    if (g.parts.length === 1 && w.pos === "形容詞" && /連用テ接続/.test(w.form || "")) g.steps.push("부사형 (~하게)");
    if (g.parts.length > 1) {
      g.surface = g.parts.map(x => x.surface).join("");
      g.reading = g.parts.map(x => x.reading).join("");
      g.conj = true;
    }
    // 덩어리 안에서 의무 표현이 완성된 경우 (行かなければならない)
    if (/な(ければ|くては|くちゃ|きゃ|いと)(なら|いけ|だめ|ダメ)/.test(g.parts.map(x => x.surface).join("")))
      g.steps = [...g.steps.filter(x => !/^(부정|가정|변화|의무|て형)/.test(x)), "의무 (~해야 한다)"];
    // 같은 종류는 한 번만 (ませんでした의 정중 두 번 등)
    g.steps = g.steps.filter((x, k, a) => a.findIndex(y => y.split(" ")[0] === x.split(" ")[0]) === k);
    out.push(g);
    i = j - 1;
  }
  return out;
}

// =====================================================================
// 형식명사·관용 표현: 사전의 첫 번째 뜻이 가사 속 뜻과 다른 말들 (ふり = 흔들기 ✗ / ~하는 척 ✓)
//   앞말(prev)과 뒤에 오는 글자(next)를 보고 뜻을 정한다. [조건, 한국어 뜻, 표현 설명]
// =====================================================================
const isPred = w => !!w && (["動詞", "形容詞", "助動詞"].includes(w.pos) || w.detail === "形容動詞語幹" || !!w.conj);
const FORMAL = {
  "ふり":   [[(p, n) => /^を(する|し|して|した|しない|しよう)/.test(n), "~하는 척", "ふりをする: ~하는 척하다"], [() => true, "척, 시늉"]],
  "振り":   [[(p, n) => /^を(する|し|して|した)/.test(n), "~하는 척", "ふりをする: ~하는 척하다"]],
  "つもり": [[() => true, "~할 생각, 작정", "つもりだ: ~할 생각이다"]],
  "はず":   [[(p, n) => /^(が|は)?(ない|なかっ|ねぇ)/.test(n), "~일 리", "はずがない: ~일 리가 없다"], [() => true, "(분명) ~일 터", "はずだ: 분명 ~일 것이다"]],
  "まま":   [[() => true, "~한 채로, 그대로", "ままで: ~한 채로"]],
  "ため":   [[p => (p && p.surface === "の") || isPred(p), "~을 위해 / ~때문에", "ために: ~을 위해"]],
  "為":     [[() => true, "~을 위해 / ~때문에", "ために: ~을 위해"]],
  "せい":   [[() => true, "~탓", "せいで: ~탓에"]],
  "おかげ": [[() => true, "~덕분", "おかげで: ~덕분에"]],
  "うち":   [[p => isPred(p), "~하는 동안(사이에)", "うちに: ~하는 동안에"], [() => true, "안 / 우리(집)"]],
  "ところ": [[p => isPred(p), "~하는 참·때", "ところだ: 막 ~하려는(한) 참이다"], [() => true, "곳, 장소"]],
  "所":     [[p => isPred(p), "~하는 참·때", "ところだ: 막 ~하려는(한) 참이다"], [() => true, "곳, 장소"]],
  "気":     [[(p, n) => /^が(する|し)/.test(n), "느낌", "気がする: ~한 느낌이 들다"],
             [(p, n) => /^に(なる|なっ|なら|なり)/.test(n), "신경, 마음", "気になる: 신경 쓰이다"],
             [(p, n) => /^に(する|し|せ)/.test(n), "신경, 마음", "気にする: 신경 쓰다"],
             [(p, n) => /^を(つけ|付け)/.test(n), "주의", "気をつける: 조심하다"],
             [(p, n) => /^が(つく|つい|付く|付い)/.test(n), "눈치, 의식", "気がつく: 깨닫다"],
             [() => true, "기분, 마음"]],
  "方":     [[(p, n, w) => w.reading === "かた" && w.detail === "接尾", "~하는 방법", "~方: ~하는 법"],
             [(p, n) => /^が(いい|良い|まし)/.test(n), "쪽, 편", "~方がいい: ~하는 편이 낫다"],
             [(p, n, w) => w.reading === "ほう", "쪽, 편"]],
  "たび":   [[() => true, "~할 때마다", "たびに: ~할 때마다"]],
  "度":     [[(p, n, w) => w.reading === "たび", "~할 때마다", "たびに: ~할 때마다"]],
  "通り":   [[p => isPred(p) || (p && p.surface === "の"), "~대로", "~通り: ~한 대로"], [() => true, "길, 거리"]],
  "とおり": [[() => true, "~대로", "~とおり: ~한 대로"]],
  "代わり": [[() => true, "대신", "代わりに: 대신에"]],
  "わけ":   [[(p, n) => /^(が|は)?(ない|なかっ|ねぇ)/.test(n), "~일 리", "わけがない: ~일 리가 없다"],
             [(p, n) => /^(じゃ|では)(ない|なく)/.test(n), "~인 것", "わけじゃない: ~인 건 아니다"],
             [() => true, "이유, 까닭 / ~인 셈"]],
  "訳":     [[(p, n) => /^(が|は)?(ない|なかっ)/.test(n), "~일 리", "わけがない: ~일 리가 없다"]],
  "中":     [[(p, n, w) => w.reading === "じゅう", "~내내, 온 ~"], [() => true, "안, 속"]],
  "時":     [[(p, n, w) => w.detail === "非自立" || isPred(p), "~할 때"]],
  "最中":   [[() => true, "한창 ~하는 중"]],
  "前":     [[p => isPred(p), "~하기 전"]],
  "後":     [[p => isPred(p), "~한 후"]],
  "限り":   [[() => true, "~하는 한", "限り: ~하는 한"]]
};
// words[i] 의 문맥 속 뜻 → { ko, expr } (해당 없으면 null)
function contextMeaning(words, i) {
  const w = words[i];
  if (w.pos === "形容詞" && w.base === "ない") return { ko: "없다", expr: "" };      // はずがない의 ない = 없다
  const rules = FORMAL[w.surface] || FORMAL[w.base];
  if (!rules || w.pos !== "名詞") return null;   // (형용사 ない는 위에서 처리)
  const prev = words[i - 1], next = words.slice(i + 1, i + 5).map(x => x.surface).join("");
  for (const [test, ko, expr] of rules) if (test(prev, next, w)) return { ko, expr: expr || "" };
  return null;
}
// 단어장 자동 번역용 기본 뜻 (문맥 없이): 규칙이 '항상'인 마지막 뜻이 있을 때만
function formalDefault(word) {
  const r = FORMAL[word];
  if (!r) return "";
  const last = r[r.length - 1];
  return last[0].length === 0 ? last[1] : "";
}

// 단어장에 넣을 단어인지 (조사·기호·조동사는 따로 처리)
const isVocabWord = w => !["助詞", "記号", "助動詞"].includes(w.pos) && !isGrammar(w) && w.surface.trim() !== "";

// 곡 전체 가사에서 단어 목록 뽑기 (이미 있는 뜻은 유지)
function buildVocab(tokenizer, lines, old = {}) {
  const vocab = {};
  lines.forEach(l => mergeCompounds(analyze(tokenizer, l.jp)).forEach(w => {
    if (isVocabWord(w)) vocab[w.base] = old[w.base] || "";
  }));
  return vocab;
}

// 단어 뜻 찾기: (보조 표현이면 문법표 먼저) → 곡 단어장 → 문법표
// 문법 요소(조동사, 보조 동사, 접미어, 조사)인지와 그 설명
function grammarOf(w) {
  if (w.pos === "助詞") return PARTICLES[w.surface] || "";
  if (w.pos === "名詞" && w.detail === "非自立") return NOUN_GRAMMAR[w.surface] || "";
  if (w.pos === "名詞" && w.detail === "接尾" && NOUN_GRAMMAR[w.surface]) return NOUN_GRAMMAR[w.surface];
  if (w.pos === "助動詞" || w.detail === "非自立" || w.detail === "接尾") return GRAMMAR[w.surface] || GRAMMAR[w.base] || "";
  return "";
}
const isGrammar = w => !!grammarOf(w);

function meaningOf(song, w) {
  const v = song.vocab || {};
  if (isGrammar(w)) return grammarOf(w);
  return dedupe(v[w.base] || v[w.surface] || GRAMMAR[w.base] || GRAMMAR[w.surface] || "");
}
// 같은 뜻이 반복되면 하나만 ("놀이, 놀이" → "놀이")
const dedupe = m => [...new Set(String(m).split(/\s*[,;]\s*/).filter(Boolean))].join(", ");

// 일본어 사전 (JMdict, 영어 뜻): 처음 필요할 때 한 번만 불러옴
// 사전 파일은 약 21MB라서, 받는 동안 진행률(%)을 알려준다. 한 번 받으면 브라우저가 저장해 두어 다음부터는 빠름
const DICT_BYTES = 21700000;                 // 압축을 풀었을 때 크기 (서버가 압축해서 보내면 받은 크기를 알 수 없어서 이 값 기준)
let _dict = null, _dictData = null, dictProgress = 0;
const _dictListeners = new Set();
const onDictProgress = f => { _dictListeners.add(f); f(dictProgress); return () => _dictListeners.delete(f); };
function _setDictProgress(p) { dictProgress = p; _dictListeners.forEach(f => f(p)); }
async function _fetchDict() {
  const res = await fetch("data/dict-ja-en.json");
  if (!res.ok || !res.body) return res.json();
  const enc = res.headers.get("content-encoding"), len = Number(res.headers.get("content-length")) || 0;
  const total = !enc && len ? len : DICT_BYTES;
  const reader = res.body.getReader(), chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length;
    _setDictProgress(Math.min(99, Math.floor(got / total * 100)));
  }
  const all = new Uint8Array(got); let pos = 0;
  for (const c of chunks) { all.set(c, pos); pos += c.length; }
  return JSON.parse(new TextDecoder().decode(all));
}
function loadDict() {
  if (!_dict) _dict = _fetchDict().catch(() => ({ k: {}, r: {} }))
                        .then(d => { _setDictProgress(100); return (_dictData = d); });
  return _dict;
}
// 단어(기본형)와 읽기로 사전 뜻 찾기. 같은 한자라도 읽기가 다르면 뜻이 달라서 읽기도 봄 (空: そら 하늘 / から 빔)
function lookupEn(dict, base, reading) {
  const k = dict.k[base];
  if (k) {
    const hit = reading && k.find(([reads]) => reads.split(",").includes(reading));
    return (hit || k[0])[1];   // [읽기들, 뜻, 자동사/타동사]
  }
  return dict.r[base] || (reading && dict.r[reading]) || "";
}

// ---------------------------------------------------------------------
// 3. 곡 데이터 저장소
//    data/songs.json(기본 샘플) + 브라우저 저장소(내가 추가·수정한 곡)
// ---------------------------------------------------------------------

const KEY_SONGS = "jls.songs", KEY_WORDS = "jls.words", KEY_CACHE = "jls.tcache";

function readStore(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch (e) { return fallback; }
}
function writeStore(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch (e) { alert("브라우저 저장 공간에 저장하지 못했어요. 사생활 보호 모드인지 확인해 주세요."); return false; }
}

// 모든 곡 불러오기
async function getAllSongs() {
  let base = [];
  try { base = (await (await fetch("data/songs.json")).json()).songs || []; } catch (e) {}
  const mine = readStore(KEY_SONGS, {});
  const list = base.map(s => mine[s.id] || s);
  Object.values(mine)
    .filter(s => !base.some(b => b.id === s.id))
    .sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0))
    .forEach(s => list.push(s));
  return list;
}

// 곡 하나 저장 (추가 또는 수정)
function saveSong(song) {
  const mine = readStore(KEY_SONGS, {});
  if (!song.addedAt) song.addedAt = Date.now();
  mine[song.id] = song;
  return writeStore(KEY_SONGS, mine);
}

function deleteSong(id) {
  const mine = readStore(KEY_SONGS, {});
  delete mine[id];
  writeStore(KEY_SONGS, mine);
}

// 모든 곡을 songs.json 파일로 내려받기 (백업용)
async function exportSongs() {
  const data = { songs: await getAllSongs() };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "songs.json";
  a.click();
}

// ---------------------------------------------------------------------
// 4. 내 단어장
// ---------------------------------------------------------------------

const getWords = () => readStore(KEY_WORDS, []);
const hasWord = base => getWords().some(w => w.base === base);

function toggleWord(entry) {
  let words = getWords();
  if (words.some(w => w.base === entry.base)) words = words.filter(w => w.base !== entry.base);
  else words.unshift({ ...entry, savedAt: Date.now() });
  writeStore(KEY_WORDS, words);
  return words.some(w => w.base === entry.base);
}

// ---------------------------------------------------------------------
// 5. 외부 서비스
// ---------------------------------------------------------------------

// (1) LRCLIB: 무료 공개 가사 DB. 제목·가수로 검색하면 줄별 시간이 붙은 가사를 준다
async function searchLyrics(title, artist) {
  const p = new URLSearchParams({ track_name: title });
  if (artist) p.set("artist_name", artist);
  let res = await fetch("https://lrclib.net/api/search?" + p);
  if (!res.ok) throw new Error("가사 검색 서버 오류 (" + res.status + ")");
  let list = await res.json();
  if (!list.length) {               // 결과가 없으면 제목+가수를 한 번에 넣어 다시 검색
    res = await fetch("https://lrclib.net/api/search?q=" + encodeURIComponent((title + " " + (artist || "")).trim()));
    list = res.ok ? await res.json() : [];
  }
  // 시간 정보가 있는 결과를 위로
  return list.sort((a, b) => (b.syncedLyrics ? 1 : 0) - (a.syncedLyrics ? 1 : 0));
}

// LRC 형식 "[00:12.34] 가사" → 가사 줄 목록 [{no, verse, start, end, jp, ko}]
function parseLRC(lrc, duration) {
  const items = [];
  lrc.split(/\r?\n/).forEach(row => {
    const tags = [...row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    const text = row.replace(/\[[^\]]*\]/g, "").trim();
    tags.forEach(t => items.push({ t: Math.round((+t[1] * 60 + +t[2]) * 100) / 100, text }));
  });
  items.sort((a, b) => a.t - b.t);

  const lines = [];
  let verse = 1, gap = false, lastStart = null;
  items.forEach((it, i) => {
    if (!it.text) { gap = true; return; }                 // 빈 줄 = 간주 → 다음 절
    if (lines.length && (gap || it.t - lastStart > 12)) verse++;
    gap = false; lastStart = it.t;
    const next = items[i + 1];
    lines.push({
      no: lines.length + 1, verse, start: it.t,
      end: next ? next.t : (duration || it.t + 6),
      jp: it.text, ko: ""
    });
  });
  return lines;
}

// 시간 정보 없는 일반 가사 → 줄 목록 (빈 줄 = 절 구분, 시간은 비워 둠)
function parsePlain(text) {
  const lines = [];
  let verse = 1;
  text.split(/\r?\n/).forEach(r => {
    if (!r.trim()) { if (lines.length && lines[lines.length - 1].verse === verse) verse++; return; }
    lines.push({ no: lines.length + 1, verse, jp: r.trim(), ko: "" });
  });
  return lines;
}

// (1) 구글 번역: config.js에서 켜면 사용. 키는 YouTube와 같은 키 (Cloud Translation API를 켜 둔 키)
// (2) MyMemory: 구글 하루 한도를 다 썼을 때만 쓰는 임시 무료 번역
let _googleOff = false, translateNotice = "";

// 구글 하루 한도 상태: 한도에 걸리면 '다시 쓸 수 있는 시각'을 브라우저에 기억해 둠 (새로고침해도 유지)
//   구글 할당량은 미국 태평양 시간 자정에 초기화됨 (한국 시간 오후 4~5시)
const KEY_GQUOTA = "jls.gquota";
function nextQuotaReset() {
  const now = new Date();
  const la = new Date(now.toLocaleString("en-US", { timeZone: "America/Los_Angeles" }));
  const offset = now.getTime() - la.getTime();             // 태평양 시간과의 차이
  const mid = new Date(la); mid.setHours(24, 0, 0, 0);     // 태평양 시간 다음 자정
  return mid.getTime() + offset;
}
function quotaUntil() {
  const t = Number(localStorage.getItem(KEY_GQUOTA) || 0);
  if (t && Date.now() >= t) { localStorage.removeItem(KEY_GQUOTA); return 0; }
  return t;
}
const fmtClock = t => new Date(t).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });

// 이 브라우저의 하루 사용량 (구글 한도와 같은 기준인 미국 태평양 시간 날짜로 셈)
const KEY_USAGE = "jls.usage";
const pacificDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
function getUsage() {
  const u = readStore(KEY_USAGE, {});
  return u.day === pacificDay() ? u : { day: pacificDay(), g: 0, yt: 0 };
}
function addUsage(kind, n) { const u = getUsage(); u[kind] = (u[kind] || 0) + n; writeStore(KEY_USAGE, u); }
const googleCap = () => (typeof GOOGLE_CHARS_PER_BROWSER !== "undefined" ? GOOGLE_CHARS_PER_BROWSER : 0);
const ytCap = () => (typeof YT_SEARCHES_PER_BROWSER !== "undefined" ? YT_SEARCHES_PER_BROWSER : 0);
const googleShareUsed = () => googleCap() > 0 && getUsage().g >= googleCap();

// 화면 위쪽(메뉴 옆)의 번역 상태 표시
function updateTranslateBadge() {
  const el = document.getElementById("gstate");
  if (!el) return;
  const until = quotaUntil();
  let cls = "ok", text = "번역: 구글 번역 사용 중";
  if (until) { cls = "over"; text = `오늘 구글 번역 한도 초과 · 임시 무료 번역 중 (${fmtClock(until)}쯤 다시 구글)`; }
  else if (googleShareUsed()) { cls = "over"; text = `이 브라우저의 오늘 번역 몫(${googleCap().toLocaleString()}자) 다 씀 · 임시 무료 번역 중 (${fmtClock(nextQuotaReset())}쯤 다시 구글)`; }
  else if (Date.now() < _googlePauseUntil) { cls = "over"; text = "구글 번역 잠깐 쉬는 중(1분당 한도) · 임시 무료 번역"; }
  else if (_googleOff) { cls = "err"; text = "구글 번역 오류 · 임시 무료 번역 중"; }
  else if (!googleKey()) { cls = "err"; text = "구글 번역 꺼짐 · 무료 번역 사용"; }
  el.className = "gstate " + cls;
  el.textContent = text;
  el.title = translateNotice || "";
}

function googleKey() {
  if (_googleOff || quotaUntil() || googleShareUsed() || Date.now() < _googlePauseUntil) return "";
  if (typeof GOOGLE_TRANSLATE_KEY !== "undefined" && GOOGLE_TRANSLATE_KEY) return GOOGLE_TRANSLATE_KEY;
  if (typeof USE_GOOGLE_TRANSLATE !== "undefined" && USE_GOOGLE_TRANSLATE && typeof YT_API_KEY !== "undefined") return YT_API_KEY;
  return "";
}
// 1분당 한도(구글 콘솔에서 1분 10,000자로 설정)를 넘지 않게, 보내기 전에 스스로 속도 조절
//   최근 1분 동안 보낸 글자가 8,000자를 넘을 것 같으면 잠깐 기다렸다가 보냄
const _gSent = [];                              // [보낸 시각, 글자 수]
async function _gThrottle(n) {
  for (;;) {
    const now = Date.now();
    while (_gSent.length && now - _gSent[0][0] > 60000) _gSent.shift();
    const used = _gSent.reduce((a, x) => a + x[1], 0);
    if (used + n <= 8000 && _gSent.length < 300) { _gSent.push([now, n]); return; }
    await new Promise(r => setTimeout(r, Math.max(500, 60000 - (now - _gSent[0][0]) + 50)));
  }
}
let _googlePauseUntil = 0;                      // 1분당 한도에 걸렸을 때 잠깐 쉬는 시각
async function googleTranslate(text, from, tryN = 0) {
  await _gThrottle(text.length);
  const res = await fetch("https://translation.googleapis.com/language/translate/v2?key=" + encodeURIComponent(googleKey()), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ q: [text], source: from, target: "ko", format: "text" })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = String(data.error?.message || "");
    const perDay = /per day/i.test(msg);
    const rate = !perDay && (res.status === 429 || (res.status === 403 && /rate|per minute|quota/i.test(msg)));
    // 1분당 한도: 조금 기다렸다가 다시 (두 번까지)
    if (rate && tryN < 2) {
      await new Promise(r => setTimeout(r, 15000 * (tryN + 1)));
      if (googleKey()) return googleTranslate(text, from, tryN + 1);
      return null;
    }
    if (perDay) {                                // 하루 한도: 한도가 초기화될 때까지 무료 번역
      try { localStorage.setItem(KEY_GQUOTA, String(nextQuotaReset())); } catch (e) {}
      translateNotice = "오늘 구글 번역 사용량을 다 썼어요. 그동안은 무료 번역으로 임시 번역했어요. " +
        `구글 사용량이 다시 채워진 뒤(${fmtClock(nextQuotaReset())}쯤) 곡을 다시 열면 구글 번역으로 바꿔 넣어요.`;
    } else if (rate) {                           // 1분당 한도: 3분만 쉬고 다시 구글로
      _googlePauseUntil = Date.now() + 3 * 60000;
      translateNotice = "구글 번역이 1분당 한도에 걸려서 잠깐 무료 번역으로 임시 번역했어요. " +
        "몇 분 뒤 곡을 다시 열면 구글 번역으로 바꿔 넣어요.";
    } else {                                     // 키·설정 문제: 이번 방문 동안은 무료 번역
      _googleOff = true;
      translateNotice = `구글 번역을 쓰지 못했어요. (${msg || res.status}) 그동안은 무료 번역으로 임시 번역했어요.`;
    }
    console.warn(translateNotice, msg);
    updateTranslateBadge();
    return null;
  }
  return data.data.translations[0].translatedText;
}

// 번역: 구글 번역을 먼저 쓰고, 구글 한도를 다 썼을 때만 무료 번역(MyMemory)으로 임시 번역
//   무료 번역 결과는 '임시'로 기억해 두었다가(isFreeResult), 구글을 다시 쓸 수 있을 때 구글 번역으로 바꿔 넣는다.
const _freeOut = new Set();
const isFreeResult = text => _freeOut.has(text);
async function translate(text, word = false, from = "ja") {
  text = text.trim();
  if (!text) return "";
  const mode = (from === "en" ? "en:" : word ? "w:" : "");
  const cache = readStore(KEY_CACHE, {});
  if (cache["g" + mode + text]) return cache["g" + mode + text];

  // 이 브라우저의 하루 몫을 넘게 되면 구글 대신 임시 무료 번역
  if (googleKey() && googleCap() > 0 && getUsage().g + text.length > googleCap()) {
    addUsage("g", googleCap());                    // 몫을 다 쓴 것으로 표시
    translateNotice = `이 브라우저에서 오늘 쓸 수 있는 구글 번역(${googleCap().toLocaleString()}자)을 다 써서 무료 번역으로 임시 번역했어요. ` +
      `${fmtClock(nextQuotaReset())}쯤부터 곡을 다시 열면 구글 번역으로 바꿔 넣어요.`;
    updateTranslateBadge();
  }
  if (googleKey()) {
    const g = await googleTranslate(text, from);
    if (g != null) {
      addUsage("g", text.length);
      cache["g" + mode + text] = g.replace(/[.。]$/, "");
      writeStore(KEY_CACHE, cache);
      return cache["g" + mode + text];
    }
  }

  // ---- 여기부터 무료 번역 (구글 한도를 다 쓴 경우) ----
  if (quotaUntil() && !translateNotice)
    translateNotice = `오늘 구글 번역 사용량을 다 써서 무료 번역으로 임시 번역했어요. ${fmtClock(quotaUntil())}쯤부터 곡을 다시 열면 구글 번역으로 바꿔 넣어요.`;
  const fkey = "f" + mode + text;
  if (cache[fkey]) { _freeOut.add(cache[fkey]); return cache[fkey]; }
  try {
    const j = await (await fetch(`https://api.mymemory.translated.net/get?langpair=${from}|ko&q=` + encodeURIComponent(text))).json();
    let out = String(j.responseData?.translatedText || "");
    if (word || from === "en") {      // 단어는 사람들이 저장한 번역 기록 대신 기계 번역 결과를 우선
      const mt = (j.matches || []).find(m => /MT/i.test(m["created-by"] || "") && m.translation);
      if (mt) out = String(mt.translation);
    }
    if (j.responseStatus != 200 || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(out) || !out) return "";
    const t = document.createElement("textarea");   // &#39; 같은 표기를 글자로 되돌리기
    t.innerHTML = out;
    cache[fkey] = t.value.replace(/[.。]$/, "");
    writeStore(KEY_CACHE, cache);
    _freeOut.add(cache[fkey]);
    return cache[fkey];
  } catch (e) { return ""; }        // 무료 번역도 안 되면 비워 두고 다음에 다시
}

// 여러 작업을 동시에 n개씩 처리 (하나씩 차례로 하면 너무 느려서)
// 하나라도 실패하면 남은 작업을 멈추고 오류를 알린다
async function pool(items, n, work) {
  let next = 0, failed = null;
  const runner = async () => {
    while (!failed && next < items.length) {
      const i = next++;
      try { await work(items[i], i); } catch (e) { failed = e; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, runner));
  if (failed) throw failed;
}

// 여러 문장을 번역 (동시에 3개씩, 진행률 표시)
// 단어의 한국어 뜻 만들기
// 1) 사전(JMdict)에 있으면 그 영어 뜻의 앞부분(가장 대표적인 뜻)을 한국어로 번역 → 문맥이 분명해서 정확함
// 2) 사전에 없으면 일본어 단어를 바로 번역
// 단어 뜻(한국어): 구글로 일본어 → 한국어를 바로 번역 (영어를 거치면 뜻이 어긋나기 쉬워서)
//   - 구글이 번역을 못 하고 일본어를 그대로 돌려주면 → 영어 사전 뜻을 한국어로
//   - 구글 한도를 다 쓴 날 → 영어 사전 첫 뜻을 무료 번역으로 임시 번역 (다음에 구글로 다시)
async function wordMeaningKo(tokenizer, dict, word) {
  if (formalDefault(word)) return formalDefault(word);         // ふり → 척 (사전 첫 뜻 '흔들기' 대신)
  const hasJa = t => /[ぁ-ゖァ-ヺ一-龯々]/.test(t);
  if (googleKey()) {
    const ko = await translate(word, true, "ja");
    if (ko && !isFreeResult(ko) && !hasJa(ko)) return dedupe(ko);
  }
  const reading = toHiragana(tokenizer.tokenize(word)[0]?.reading || "");
  const en = lookupEn(dict, word, myReadings()[word] || READING_FIX[word] || reading);
  if (!en) return "";
  const main = en.split(" / ")[0].split("; ").slice(0, googleKey() ? 2 : 1).join("; ");
  const ko = await translate(main, true, "en");
  const out = dedupe(ko);
  if (isFreeResult(ko)) _freeOut.add(out);                     // 무료 번역이면 '임시' 표시 유지
  return out;
}

// 가사 해석: 한 줄씩 따로 번역하면 문장이 끊겨서 어색해지므로, 같은 절의 줄들을 한 번에(줄바꿈 포함) 번역한 뒤
// 다시 줄별로 나눈다. 줄 수가 맞지 않으면 그 묶음만 한 줄씩 번역한다.
//   items: [{ i: 줄 번호, jp: 일본어, verse: 절 }]  →  onLine(i, 한국어) 로 하나씩 알려줌
async function translateLines(items, onLine) {
  const limit = googleKey() ? 1200 : 150;            // 무료 번역은 한 번에 보낼 수 있는 글자가 적음
  const groups = [];
  items.forEach(it => {
    const g = groups[groups.length - 1];
    const prev = g && g[g.length - 1];
    const size = g ? g.reduce((n, x) => n + x.jp.length + 1, 0) : 0;
    if (g && prev.verse === it.verse && prev.i === it.i - 1 && size + it.jp.length < limit) g.push(it);
    else groups.push([it]);
  });
  await pool(groups, 2, async g => {
    if (g.length > 1) {
      const whole = await translate(g.map(x => x.jp).join("\n"));
      const out = whole.split(/\r?\n/).map(t => t.trim()).filter(Boolean);
      if (isFreeResult(whole)) out.forEach(t => _freeOut.add(t));        // 무료 번역이면 나눈 줄도 '임시'로
      if (out.length === g.length) { g.forEach((x, k) => onLine(x.i, out[k])); return; }
    }
    for (const x of g) onLine(x.i, await translate(x.jp));   // 줄 수가 안 맞으면 한 줄씩
  });
}

async function translateMany(texts, onProgress, word = false) {
  const out = new Array(texts.length);
  let done = 0;
  await pool(texts, 3, async (t, i) => {
    out[i] = await translate(t, word);
    onProgress && onProgress(++done, texts.length, i, out[i]);
  });
  return out;
}

// (3) 추천 곡 목록 (data/catalog.json): 제목·가수만 들어 있음
async function getCatalog() {
  try { return (await (await fetch("data/catalog.json")).json()).songs || []; } catch (e) { return []; }
}

// 추천 곡을 골랐을 때: LRCLIB에서 가사를 불러와 학습용 곡 데이터로 만들고 저장
// 추천 곡의 가사를 LRCLIB에서 찾기: 시간 정보가 있는 버전을 우선 (없으면 가사만 있는 버전, 그것도 없으면 null)
async function findCatalogLyrics(entry) {
  let list = await searchLyrics(entry.title, entry.artist);
  // 시간 정보가 있는 결과가 없으면 다른 방법으로 한 번 더 찾기 (제목+가수를 한 줄로, 제목만)
  if (!list.some(r => r.syncedLyrics)) {
    for (const q of [`${entry.title} ${entry.artist}`, entry.title]) {
      try {
        const more = await (await fetch("https://lrclib.net/api/search?q=" + encodeURIComponent(q))).json();
        const hit = more.filter(r => r.syncedLyrics && !r.instrumental &&
          (!entry.artist || (r.artistName || "").toLowerCase().includes(entry.artist.split(/[ ×&]/)[0].toLowerCase())));
        if (hit.length) { list = hit.concat(list); break; }
      } catch (e) {}
    }
  }
  return list.find(r => r.syncedLyrics && !r.instrumental) || list.find(r => r.plainLyrics && !r.instrumental) || null;
}

async function loadCatalogSong(entry) {
  const tokenizer = await loadTokenizer();
  const found = await findCatalogLyrics(entry);
  if (!found) throw new Error("가사 DB에서 이 곡을 찾지 못했어요. '곡 검색'에서 다른 표기로 찾아보세요.");
  const lines = found.syncedLyrics ? parseLRC(found.syncedLyrics, found.duration) : parsePlain(found.plainLyrics);
  const song = {
    id: "cat-" + entry.id, title: entry.title, titleKo: entry.titleKo, artist: entry.artist,
    youtubeId: "", source: "LRCLIB", duration: found.duration,
    lines, vocab: buildVocab(tokenizer, lines)
  };
  saveSong(song);
  return song;
}

// ---------------------------------------------------------------------
// 6. YouTube
// ---------------------------------------------------------------------

function getVideoId(text) {
  text = (text || "").trim();
  if (/^[\w-]{11}$/.test(text)) return text;
  const m = text.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/);
  return m ? m[1] : null;
}

const YT_ERRORS = {
  2: "영상 주소가 올바르지 않아요.",
  5: "브라우저에서 이 영상을 재생할 수 없어요.",
  100: "삭제됐거나 비공개인 영상이에요.",
  101: "영상 주인이 다른 사이트에서 재생하는 걸 막아 둔 영상이에요. 다른 영상(가사 영상, 라이브 등)으로 시도해 보세요.",
  150: "영상 주인이 다른 사이트에서 재생하는 걸 막아 둔 영상이에요. 다른 영상(가사 영상, 라이브 등)으로 시도해 보세요.",
  153: "재생 설정 오류예요. 주소창의 127.0.0.1을 localhost로 바꿔서 열어 보세요."
};

// YouTube Data API 키: 브라우저에 저장한 키 → config.js의 키 순서로 사용
const KEY_YT = "jls.ytkey";
function getYtKey() {
  try { const k = localStorage.getItem(KEY_YT); if (k) return k; } catch (e) {}
  return typeof YT_API_KEY !== "undefined" ? YT_API_KEY : "";
}
function setYtKey(k) { try { k ? localStorage.setItem(KEY_YT, k.trim()) : localStorage.removeItem(KEY_YT); } catch (e) {} }

// "PT3M45S" → 225초
function isoToSec(iso) {
  const m = (iso || "").match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
}

// 곡 제목·가수로 YouTube 영상 후보 찾기
// 다른 사이트에서 재생할 수 있는 영상만, 곡 길이와 가까운 순서로 정렬해서 아이디 목록을 돌려줌
// 유튜브 검색 한 번 (검색어 → 영상 번호, 채널 이름)
async function _ytSearch(query, key) {
  if (ytCap() > 0 && getUsage().yt >= ytCap())
    throw new Error(`이 브라우저에서 오늘 영상 자동 찾기(${ytCap()}번)를 다 썼어요. 'YouTube에서 찾기'로 영상을 찾아 주소를 넣어 주세요. ` +
                    `(${fmtClock(nextQuotaReset())}쯤 다시 자동으로 찾을 수 있어요)`);
  addUsage("yt", 1);
  const q = new URLSearchParams({ part: "snippet", type: "video", videoEmbeddable: "true", maxResults: "8", q: query, key });
  const res = await fetch("https://www.googleapis.com/youtube/v3/search?" + q);
  const data = await res.json();
  if (!res.ok) {
    const reason = data.error?.errors?.[0]?.reason || "";
    if (reason === "quotaExceeded") throw new Error(`오늘 사이트 전체의 YouTube 자동 찾기 사용량을 다 썼어요. 'YouTube에서 찾기'로 영상을 찾아 주소를 넣어 주세요. (${fmtClock(nextQuotaReset())}쯤 다시 돼요)`);
    throw new Error("YouTube 자동 찾기에 실패했어요. API 키가 맞는지 확인해 주세요. (" + (data.error?.message || res.status) + ")");
  }
  return (data.items || []).filter(it => it.id?.videoId).map(it => ({ id: it.id.videoId, ch: it.snippet?.channelTitle || "" }));
}

// 영상 찾기: 앨범 음원 그대로 올라간 영상(채널 이름이 '○○ - Topic')을 먼저.
//   음원 영상은 길이가 가사 시간표와 같아서 싱크가 처음부터 맞음.
//   순서: ① Topic + 길이 맞음 ② 길이 맞음(±3초) ③ 길이 비슷(±8초) ④ 나머지
async function findVideos(title, artist, duration) {
  const key = getYtKey();
  if (!key) throw new Error("NO_KEY");
  const base = `${title} ${artist || ""}`.trim();
  let found = await _ytSearch(base + " Provided to YouTube", key);     // 음원 영상 설명에 늘 들어 있는 문구
  const check = async list => {
    if (!list.length) return new Map();
    const d = await (await fetch("https://www.googleapis.com/youtube/v3/videos?" +
      new URLSearchParams({ part: "contentDetails,status", id: list.map(v => v.id).join(","), key }))).json();
    return new Map((d.items || []).map(v => [v.id, { sec: isoToSec(v.contentDetails?.duration), ok: v.status?.embeddable !== false }]));
  };
  let info = await check(found);
  const fits = (v, tol) => duration && Math.abs((info.get(v.id)?.sec || 0) - duration) <= tol;
  // 길이가 맞는 영상이 하나도 없으면 보통 검색어로 한 번 더 (뮤직비디오·가사 영상 등)
  if (!found.some(v => info.get(v.id)?.ok !== false && (duration ? fits(v, 3) : true))) {
    try {
      const more = (await _ytSearch(base, key)).filter(v => !found.some(f => f.id === v.id));
      const info2 = await check(more);
      info2.forEach((v, k) => info.set(k, v));
      found = found.concat(more);
    } catch (e) { if (!found.length) throw e; }
  }
  const list = found.filter(v => info.get(v.id)?.ok !== false);
  const rank = v => {
    const topic = / - Topic$/.test(v.ch);
    if (!duration) return topic ? 0 : 1;
    if (topic && fits(v, 3)) return 0;
    if (fits(v, 3)) return 1;
    if (fits(v, 8)) return 2;
    return 3;
  };
  return list.map((v, i) => [v, rank(v), i]).sort((x, y) => x[1] - y[1] || x[2] - y[2]).map(x => x[0].id);
}

let _ytReady = false;
const _ytWaiting = [];
window.onYouTubeIframeAPIReady = () => { _ytReady = true; _ytWaiting.splice(0).forEach(f => f()); };
const whenYouTubeReady = () => new Promise(ok => _ytReady ? ok() : _ytWaiting.push(ok));

// 상단 메뉴 표시
// ---------------------------------------------------------------------
// 곡 정보 카드: 앨범 표지(애플 iTunes 검색), 가수 이름표, 한국어·일본어 제목, 히라가나 발음
// ---------------------------------------------------------------------
// 가수 이름표 색 (가수마다 같은 색): [배경, 글자]
const ARTIST_COLORS = [["#f4c0d1", "#72243e"], ["#cecbf6", "#3c3489"], ["#9fe1cb", "#085041"], ["#fac775", "#633806"],
                       ["#b5d4f4", "#0c447c"], ["#c0dd97", "#27500a"], ["#f5c4b3", "#712b13"], ["#f7c1c1", "#791f1f"]];
const hashStr = t => { let h = 0; for (const ch of String(t)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
const artistColor = name => ARTIST_COLORS[hashStr(name) % ARTIST_COLORS.length];

// 이어진 가수 이름표: [파스텔 한글 이름][베이지 일본어·영어 이름]
function artistTagHtml(artist, artistKo) {
  const [bg, fg] = artistColor(artist || "");
  return `<span class="atag">${artistKo ? `<span class="k" style="background:${bg};color:${fg}">${esc(artistKo)}</span>` : ""}<span class="j">${esc(artist || "")}</span></span>`;
}

// 앨범 표지 찾기: iTunes 검색 (무료, 키 없음). 한 번 찾으면 브라우저에 기억
const KEY_ART = "jls.art";
function _jsonp(url, ms = 7000) {
  return new Promise((ok, fail) => {
    const cb = "_itunes" + Date.now() + Math.floor(Math.random() * 1000);
    const sc = document.createElement("script");
    const done = () => { delete window[cb]; sc.remove(); clearTimeout(t); };
    const t = setTimeout(() => { done(); fail(new Error("timeout")); }, ms);
    window[cb] = data => { done(); ok(data); };
    sc.onerror = () => { done(); fail(new Error("load")); };
    sc.src = url + "&callback=" + cb;
    document.head.appendChild(sc);
  });
}
// 애플 검색은 1분에 20번 정도만 허용 → 3.2초에 하나씩 차례로 (급한 것은 줄 맨 앞에)
const _artQueue = []; let _artBusy = false, _artLast = 0;
const _artPending = new Map();
function findArtwork(id, title, artist, urgent = false) {
  const cache = readStore(KEY_ART, {});
  if (id in cache) return Promise.resolve(cache[id]);
  if (_artPending.has(id)) {                                  // 이미 줄 서 있으면 그 결과를 같이 기다림
    if (urgent) { const i = _artQueue.findIndex(j => j.id === id); if (i > 0) _artQueue.unshift(..._artQueue.splice(i, 1)); }
    return _artPending.get(id);
  }
  const pr = new Promise(ok => {
    const job = { id, run: () => _searchArtwork(id, title, artist).then(ok) };
    urgent ? _artQueue.unshift(job) : _artQueue.push(job);
  });
  _artPending.set(id, pr);
  pr.finally(() => _artPending.delete(id));
  _pumpArt();
  return pr;
}
async function _pumpArt() {
  if (_artBusy) return;
  _artBusy = true;
  while (_artQueue.length) {
    const wait = _artLast + 3200 - Date.now();
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    const job = _artQueue.shift();
    _artLast = Date.now();
    await job.run();
  }
  _artBusy = false;
}
async function _searchArtwork(id, title, artist) {
  const cache = readStore(KEY_ART, {});
  if (id in cache) return cache[id];
  const norm = t => toHiragana(String(t || "")).toLowerCase().replace(/[\s・·\-_.,!?！？'’"“”()（）]/g, "");
  let url = "";
  try {
    const q = new URLSearchParams({ term: `${title} ${artist || ""}`.trim(), country: "JP", media: "music", entity: "song", limit: "15" });
    const res = (await _jsonp("https://itunes.apple.com/search?" + q)).results || [];
    const art = norm((artist || "").split(/[×&,、]/)[0]);
    const byArtist = res.filter(r => !art || norm(r.artistName).includes(art) || art.includes(norm(r.artistName)));
    const best = byArtist.find(r => norm(r.trackName) === norm(title)) || byArtist.find(r => norm(r.trackName).includes(norm(title))) || byArtist[0];
    if (best && best.artworkUrl100) url = best.artworkUrl100.replace(/\/\d+x\d+bb\./, "/600x600bb.");
  } catch (e) { return ""; }            // 연결 문제면 기억하지 않고 다음에 다시
  cache[id] = url; writeStore(KEY_ART, cache);
  return url;
}

// 목록용 작은 표지: 처음엔 파스텔 표지, 화면에 보이면 차례로 앨범 사진으로 바꿈
function artBoxHtml(c) {
  const [bg, fg] = artistColor(c.artist || "");
  const cached = readStore(KEY_ART, {})["cat-" + c.id];
  return `<div class="lart" data-art="${esc(c.id)}" style="background:${bg};color:${fg}">` +
    (cached ? `<img src="${esc(cached)}" alt="" loading="lazy">` : `<span>${esc([...String(c.title).trim()][0] || "♪")}</span>`) + `</div>`;
}
let _artObserver = null;
function watchArtBoxes(root, catalogList) {
  const byId = new Map(catalogList.map(c => [c.id, c]));
  if (_artObserver) _artObserver.disconnect();
  _artObserver = new IntersectionObserver(entries => entries.forEach(en => {
    if (!en.isIntersecting) return;
    const box = en.target; _artObserver.unobserve(box);
    if (box.querySelector("img")) return;
    const c = byId.get(box.dataset.art); if (!c) return;
    findArtwork("cat-" + c.id, c.title, c.artist).then(url => {
      if (!url || !box.isConnected) return;
      const img = new Image(); img.alt = "";
      img.onload = () => { box.innerHTML = ""; box.appendChild(img); };
      img.src = url;
    });
  }), { rootMargin: "100px" });
  root.querySelectorAll(".lart").forEach(b => _artObserver.observe(b));
}

// =====================================================================
// 내 학습 목록(직접 담은 곡) · 최근 본 곡(자동, 최근 10곡 저장 · 곡 선택 칸에는 5곡)
//   곡 데이터(가사·번역·싱크)는 지금처럼 열어 본 곡을 모두 저장해 두고(다시 열 때 빠르게),
//   목록에 보이는 것만 둘로 나눔
// =====================================================================
const KEY_MYLIST = "jls.mylist", KEY_RECENT = "jls.recent";
const getMyList = () => readStore(KEY_MYLIST, []);
const getRecent = () => readStore(KEY_RECENT, []);
const inMyList = id => getMyList().includes(id);
function toggleMyList(id) {
  const l = getMyList(), i = l.indexOf(id);
  if (i >= 0) l.splice(i, 1); else l.unshift(id);
  writeStore(KEY_MYLIST, l);
  return i < 0;                                       // true = 방금 담음
}
function addRecent(id) {
  const l = getRecent().filter(x => x !== id);
  l.unshift(id);
  writeStore(KEY_RECENT, l.slice(0, 10));             // 첫 화면은 10곡, 곡 선택 칸은 그중 5곡
}
// 한 번만: 예전 '내 학습 목록'(열어 본 곡 전부)을 '최근 본 곡'으로 옮김. 학습 목록은 빈 상태로 시작
async function migrateLists() {
  if (!localStorage.getItem("jls.cleanup12")) {           // 한 번만: 학습 목록·최근 본 곡을 모두 비우고 새로 시작
    writeStore(KEY_MYLIST, []); writeStore(KEY_RECENT, []);
    localStorage.setItem("jls.cleanup11", "1"); localStorage.setItem("jls.cleanup12", "1");
  }
  if (localStorage.getItem("jls.cleanup11")) return;
  if (!localStorage.getItem(KEY_RECENT)) writeStore(KEY_RECENT, Object.keys(readStore("jls.songs", {})).slice(-10).reverse());
  if (!localStorage.getItem(KEY_MYLIST)) writeStore(KEY_MYLIST, []);
  localStorage.setItem("jls.cleanup11", "1");
}

// =====================================================================
// 한글 독음 (발음 그대로): たべる → 타베루, とうきょう → 토오쿄오, いっしょ → 잇쇼
//   작은 っ는 받침 ㅅ, ん은 받침 ㄴ, 장음(ー)은 앞 모음을 한 번 더
// =====================================================================
const KANA_KO = {
  あ:"아",い:"이",う:"우",え:"에",お:"오",か:"카",き:"키",く:"쿠",け:"케",こ:"코",さ:"사",し:"시",す:"스",せ:"세",そ:"소",
  た:"타",ち:"치",つ:"츠",て:"테",と:"토",な:"나",に:"니",ぬ:"누",ね:"네",の:"노",は:"하",ひ:"히",ふ:"후",へ:"헤",ほ:"호",
  ま:"마",み:"미",む:"무",め:"메",も:"모",や:"야",ゆ:"유",よ:"요",ら:"라",り:"리",る:"루",れ:"레",ろ:"로",わ:"와",ゐ:"이",ゑ:"에",を:"오",
  が:"가",ぎ:"기",ぐ:"구",げ:"게",ご:"고",ざ:"자",じ:"지",ず:"즈",ぜ:"제",ぞ:"조",だ:"다",ぢ:"지",づ:"즈",で:"데",ど:"도",
  ば:"바",び:"비",ぶ:"부",べ:"베",ぼ:"보",ぱ:"파",ぴ:"피",ぷ:"푸",ぺ:"페",ぽ:"포",ゔ:"부",
  ぁ:"아",ぃ:"이",ぅ:"우",ぇ:"에",ぉ:"오",ゃ:"야",ゅ:"유",ょ:"요",ゎ:"와"
};
const KANA_KO2 = {   // 두 글자 소리 (きゃ 등, 외래어 소리 포함)
  きゃ:"캬",きゅ:"큐",きょ:"쿄",しゃ:"샤",しゅ:"슈",しょ:"쇼",ちゃ:"차",ちゅ:"추",ちょ:"초",にゃ:"냐",にゅ:"뉴",にょ:"뇨",
  ひゃ:"햐",ひゅ:"휴",ひょ:"효",みゃ:"먀",みゅ:"뮤",みょ:"묘",りゃ:"랴",りゅ:"류",りょ:"료",ぎゃ:"갸",ぎゅ:"규",ぎょ:"교",
  じゃ:"자",じゅ:"주",じょ:"조",ぢゃ:"자",ぢゅ:"주",ぢょ:"조",びゃ:"뱌",びゅ:"뷰",びょ:"뵤",ぴゃ:"퍄",ぴゅ:"퓨",ぴょ:"표",
  ふぁ:"화",ふぃ:"휘",ふぇ:"훼",ふぉ:"훠",てぃ:"티",でぃ:"디",とぅ:"투",どぅ:"두",うぃ:"위",うぇ:"웨",うぉ:"워",
  ゔぁ:"바",ゔぃ:"비",ゔぇ:"베",ゔぉ:"보",しぇ:"셰",じぇ:"제",ちぇ:"체",つぁ:"차",いぇ:"예",くぁ:"콰"
};
const _HB = 0xac00;
const _jong = (syl, t) => { const c = syl.charCodeAt(0) - _HB; return c >= 0 && c < 11172 && c % 28 === 0 ? String.fromCharCode(syl.charCodeAt(0) + t) : null; };
const _vowelOf = syl => { const c = syl.charCodeAt(0) - _HB; if (c < 0 || c >= 11172) return ""; return "아애야얘어에여예오와왜외요우워웨위유으의이"[Math.floor((c % 588) / 28)]; };
function kanaToHangul(kana) {
  const h = toHiragana(String(kana || ""));
  const out = [];
  for (let i = 0; i < h.length; i++) {
    const two = h.slice(i, i + 2);
    if (KANA_KO2[two]) { out.push(KANA_KO2[two]); i++; continue; }
    const ch = h[i];
    if (ch === "っ") { const p = out.length && _jong(out[out.length - 1], 19); if (p) out[out.length - 1] = p; continue; }   // 받침 ㅅ
    if (ch === "ん") { const p = out.length && _jong(out[out.length - 1], 4); if (p) out[out.length - 1] = p; else out.push("응"); continue; }   // 받침 ㄴ
    if (ch === "ー") { const v = out.length && _vowelOf(out[out.length - 1]); if (v) out.push(v); continue; }   // 장음: 앞 모음 반복
    // 장음처럼 읽히는 모음: お단+う → 오, え단+い → 에 (とう → 토오, めい → 메에)
    const pv = out.length ? _vowelOf(out[out.length - 1]) : "";
    if (ch === "う" && /[오요]/.test(pv)) { out.push("오"); continue; }
    if (ch === "い" && /[에예]/.test(pv)) { out.push("에"); continue; }
    out.push(KANA_KO[ch] || ch);
  }
  return out.join("");
}
// 사용자가 직접 고친 한글 독음 (모든 곡에 공통)
const KEY_HANGUL = "jls.hangul";
const myHangul = () => readStore(KEY_HANGUL, {});
function setMyHangul(base, value) {
  const m = myHangul(); value = String(value || "").trim();
  if (value) m[base] = value; else delete m[base];
  writeStore(KEY_HANGUL, m);
}
const hangulOf = (base, reading) => myHangul()[base] || kanaToHangul(reading || "");

// =====================================================================
// 예문 하이라이트: 가사 줄에서 그 단어가 나온 부분을 칠함
//   단어(어간) = 진한 노랑 <mark>, 뒤에 붙은 활용 부분 = 연한 노랑 <mark class="tail">
// =====================================================================
function highlightHtml(tokenizer, line, base) {
  if (!line) return "";
  if (!tokenizer || !base) return esc(line);
  const words = groupConjugation(mergeCompounds(analyze(tokenizer, line)));
  let pos = 0, out = "", done = false;
  for (const w of words) {
    const idx = line.indexOf(w.surface, pos);
    if (idx < 0) continue;
    out += esc(line.slice(pos, idx));
    const hit = !done && (w.base === base || w.potential === base || (w.nominal && w.nominal[0] === base) ||
                          (w.compound && w.base === base));
    if (hit) {
      done = true;
      const head = w.parts ? w.parts[0].surface : w.surface;
      const tail = w.surface.slice(head.length);
      out += `<mark>${esc(head)}</mark>` + (tail ? `<mark class="tail">${esc(tail)}</mark>` : "");
    } else out += esc(w.surface);
    pos = idx + w.surface.length;
  }
  out += esc(line.slice(pos));
  if (!done) {                                           // 분석으로 못 찾으면 글자 그대로 찾아보기
    const i = line.indexOf(base);
    if (i >= 0) return esc(line.slice(0, i)) + `<mark>${esc(base)}</mark>` + esc(line.slice(i + base.length));
  }
  return out;
}

// =====================================================================
// 곡 카드 배경: 앨범 표지(기억된 것) → 유튜브 썸네일(열어 본 곡) → 가수 색 그라데이션
// =====================================================================
function coverStyle(c, savedSong) {
  const [a] = ARTIST_COLORS[hashStr(c.artist || "") % ARTIST_COLORS.length];
  const [b] = ARTIST_COLORS[(hashStr(c.artist || "") + 3) % ARTIST_COLORS.length];
  const art = readStore(KEY_ART, {})["cat-" + c.id];
  const yt = savedSong && savedSong.youtubeId ? `https://i.ytimg.com/vi/${encodeURIComponent(savedSong.youtubeId)}/hqdefault.jpg` : "";
  const img = art || yt;
  return `background:${img ? `url('${img.replace(/'/g, "%27")}') center/cover, ` : ""}linear-gradient(135deg, ${a}, ${b})`;
}

// =====================================================================
// 카카오톡·인스타그램 등 앱 안 브라우저 안내 (휴대폰)
// =====================================================================
function inAppName() {
  const ua = navigator.userAgent || "";
  if (/KAKAOTALK/i.test(ua)) return "카카오톡";
  if (/NAVER\(inapp|NAVER/i.test(ua) && /inapp/i.test(ua)) return "네이버 앱";
  if (/Instagram/i.test(ua)) return "인스타그램";
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return "페이스북";
  if (/\bLine\//i.test(ua)) return "라인";
  if (/everytimeApp/i.test(ua)) return "에브리타임";
  if (/DaumApps/i.test(ua)) return "다음 앱";
  if (/; wv\)/.test(ua) && /Android/i.test(ua)) return "앱";
  return "";
}
function renderInAppNotice() {
  const name = inAppName(), wrap = document.querySelector(".wrap");
  if (!name || !wrap || localStorage.getItem("jls.inappClosed") || document.getElementById("inapp")) return;
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/i.test(ua), url = location.href;
  let openBtn = "";
  if (name === "카카오톡") openBtn = `<a class="ia-open" href="kakaotalk://web/openExternal?url=${encodeURIComponent(url)}">외부 브라우저로 열기</a>`;
  else if (!ios) openBtn = `<a class="ia-open" href="intent://${url.replace(/^https?:\/\//, "")}#Intent;scheme=${location.protocol.replace(":", "")};package=com.android.chrome;end">Chrome으로 열기</a>`;
  const d = document.createElement("div");
  d.id = "inapp"; d.className = "inapp";
  d.innerHTML = `<button class="ia-x" aria-label="안내 닫기">✕</button>
    <b>📱 ${esc(name)} 안에서 열렸어요</b>
    <p>영상 재생이나 내 단어장이 잘 안 될 수 있어요. ${ios ? "Safari로" : "Chrome으로"} 여는 걸 추천해요.</p>
    ${!openBtn ? `<div class="ia-steps"><div><span>⋯</span>① 화면 위·아래의<br>⋯ 메뉴 누르기</div><div><span>🧭</span>② '${ios ? "Safari" : "브라우저"}로<br>열기' 고르기</div></div>` : ""}
    <div class="ia-btns">${openBtn}<button class="ia-copy ghost small">주소 복사</button></div>
    <p class="ia-sm">단어장은 '내 단어장 → 내보내기 / 가져오기'로 옮길 수 있어요.</p>`;
  const banner = document.getElementById("banner");
  if (banner) banner.after(d); else wrap.prepend(d);
  d.querySelector(".ia-x").addEventListener("click", () => { localStorage.setItem("jls.inappClosed", "1"); d.remove(); });
  d.querySelector(".ia-copy").addEventListener("click", async e => {
    try { await navigator.clipboard.writeText(url); e.target.textContent = "복사했어요"; }
    catch (err) { prompt("주소를 복사하세요", url); }
  });
}

// 오른쪽 아래 '맨 위로 / 맨 아래로' 버튼 (필요할 때만 보임)
function renderScrollButtons() {
  if (document.getElementById("scrollBtns")) return;
  const d = document.createElement("div");
  d.id = "scrollBtns"; d.className = "scroll-btns";
  d.innerHTML = `<button id="toTop" aria-label="맨 위로" title="맨 위로">▲<span>맨 위로</span></button>
                 <button id="toBottom" aria-label="맨 아래로" title="맨 아래로">▼<span>맨 아래로</span></button>`;
  document.body.appendChild(d);
  const go = top => {
    dispatchEvent(new WheelEvent("wheel"));               // 학습 화면: 직접 스크롤한 것으로 보고 자동 따라가기를 잠시 멈춤
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    scrollTo({ top: top ? 0 : document.documentElement.scrollHeight, behavior: calm ? "auto" : "smooth" });
  };
  d.querySelector("#toTop").addEventListener("click", () => go(true));
  d.querySelector("#toBottom").addEventListener("click", () => go(false));
  const update = () => {
    const y = scrollY, max = document.documentElement.scrollHeight - innerHeight;
    d.querySelector("#toTop").hidden = y < 200;
    d.querySelector("#toBottom").hidden = max - y < 200;
    d.hidden = max < 400;                                 // 짧은 페이지는 숨김
  };
  addEventListener("scroll", update, { passive: true });
  addEventListener("resize", update);
  new ResizeObserver(update).observe(document.body);
  update();
}

// ---------------------------------------------------------------------
// 페이지 맨 위 배너: 주먹밥 캐릭터 + 제목 + 오늘의 추천 곡
//   추천 곡은 날짜로 정해서(같은 날에는 누구에게나 같은 곡) 매일 바뀜
// ---------------------------------------------------------------------
const ONIGIRI_SVG = `<svg class="oni" width="46" height="42" viewBox="0 0 46 42" aria-hidden="true">
  <path d="M23 4 C33 4 42 22 42 30 C42 37 36 40 23 40 C10 40 4 37 4 30 C4 22 13 4 23 4 Z" fill="#ffffff" stroke="#e3c77a" stroke-width="1.5"/>
  <rect x="13" y="27" width="20" height="13" rx="2" fill="#3b4a3a"/>
  <path d="M8 22 C8 8 38 8 38 22" fill="none" stroke="#c0577a" stroke-width="3" stroke-linecap="round"/>
  <rect x="4" y="19" width="7" height="10" rx="3" fill="#c0577a"/><rect x="35" y="19" width="7" height="10" rx="3" fill="#c0577a"/>
  <circle cx="18" cy="22" r="1.8" fill="#3b362c"/><circle cx="28" cy="22" r="1.8" fill="#3b362c"/>
  <path d="M21 25 Q23 27 25 25" fill="none" stroke="#3b362c" stroke-width="1.3" stroke-linecap="round"/>
  <ellipse cx="15" cy="25.5" rx="2.2" ry="1.3" fill="#f4b6c8"/><ellipse cx="31" cy="25.5" rx="2.2" ry="1.3" fill="#f4b6c8"/>
</svg>`;

// 날짜(예: 2026-12-08) → 곡 번호. 같은 날짜면 항상 같은 번호
function todayPick(list) {
  const d = new Date(), key = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return list[h % list.length];
}

async function renderBanner() {
  const wrap = document.querySelector(".wrap");
  if (!wrap || document.getElementById("banner")) return;
  const b = document.createElement("header");
  b.id = "banner"; b.className = "banner";
  b.innerHTML = `${ONIGIRI_SVG}
    <a class="b-title" href="index.html">J-Pop <span>Lyrics</span> Study</a>
    <span class="b-sep" aria-hidden="true"></span>
    <span class="b-label">🎧<span class="b-lt"> 오늘의 추천 곡</span></span>
    <span class="b-song" id="bSong">…</span>
    <a class="b-go" id="bGo" href="index.html">바로 학습</a>`;
  wrap.prepend(b);
  const list = await getCatalog();
  if (!list.length) { $("bSong").textContent = "곡 목록을 불러오지 못했어요"; return; }
  const c = todayPick(list);
  $("bSong").innerHTML = `<span lang="ja">${esc(c.title)}</span>${c.titleKo ? " · " + esc(c.titleKo) : ""}`;
  $("bSong").title = c.artistKo || c.artist || "";
  $("bGo").href = "index.html?cat=" + encodeURIComponent(c.id);
}

function renderNav(current) {
  const items = [
    ["index.html", "가사 학습"], ["artists.html", "가수별 찾기"], ["search.html", "곡 검색"],
    ["vocab.html", "단어·해석 편집"], ["wordbook.html", "내 단어장"]
  ];
  $("nav").innerHTML = items.map(([href, name]) =>
    `<a href="${href}" class="${href === current ? "on" : ""}">${name}</a>`).join("") +
    `<span id="gstate" class="gstate"></span>`;
  updateTranslateBadge();
  setInterval(updateTranslateBadge, 60000);               // 한도 초기화 시각이 지나면 표시도 바뀌게
  // 배너를 맨 위에 두고, 메뉴는 배너 바로 아래로 (앱 안 브라우저면 배너 아래에 안내 띠)
  renderBanner();
  const wrap = document.querySelector(".wrap"), nav = $("nav"), banner = document.getElementById("banner");
  if (wrap && nav && banner) banner.after(nav);
  renderInAppNotice();
  renderScrollButtons();
}
