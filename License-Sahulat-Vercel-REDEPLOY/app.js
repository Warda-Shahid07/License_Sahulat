/* License Sahulat – frontend logic (vanilla JS, no build step, no dependencies).
 * The ONLY place that talks to the backend is `askBackend()` below. */
(() => {
'use strict';

/* ---------------- config ---------------- */
const CFG = Object.assign(
  { API_URL: '', CHAT_PATH: '/chat', MESSAGE_FIELD: 'query', RESPONSE_FIELD: 'answer', SEND_LANGUAGE: false, TIMEOUT_MS: 45000 },
  window.APP_CONFIG || {}
);
const MAX = 500;
const REFUSAL_RE = /maazrat!|official record mein nahi mili/i; // the mandated refusal line

/* ---------------- tiny helpers ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const ic = (name) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'ic'); const u = document.createElementNS(NS, 'use'); u.setAttribute('href', '#i-' + name); s.appendChild(u); return s; };
const logoAvatar = () => { const d = el('div', 'aav'); const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 120 104'); const u = document.createElementNS(NS, 'use'); u.setAttribute('href', '#logo'); s.appendChild(u); d.appendChild(s); return d; };
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const isHttp = (u) => /^https?:\/\//i.test(u || '');
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } },
};

/* ---------------- input safety ---------------- */
const CNIC = /\b\d{5}-?\d{7}-?\d\b/g;
const PHONE = /(?:\+92|0092|0)\s?-?3\d{2}\s?-?\d{7}\b/g;
function cleanQuery(raw) {
  return String(raw || '')
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim().slice(0, MAX)
    .replace(CNIC, '*****-*******-*')   // CNIC and phone numbers are masked before
    .replace(PHONE, '03**-*******');    // being sent, stored or displayed
}

/* ---------------- translations ---------------- */
const T = {
  en: {
    brandSub: 'Punjab Driving<br>Licence Guide', newChat: 'New chat', myQ: 'My questions', steps: 'Licence steps', saved: 'Saved answers',
    official: 'Official-source answers', badge: 'PUNJAB DRIVING LICENCE GUIDE', h1: 'Your licence journey, made simple.',
    sub: 'Ask in English, Urdu or Roman Urdu. Get guidance grounded in official records.',
    quickQ: 'Which licence would you like to know about?', chipMoto: 'Motorcycle', chipCar: 'Car', chipLearner: 'Learner permit',
    placeholder: 'Type your question here…', note: 'If information is not confirmed, the assistant will say so rather than guess.',
    max: 'Max 500 characters', safe: 'Your question is checked for safe input',
    wTitle: 'Salam! Which licence question can I help with?', wText: 'Ask about learner permits, documents, fees, renewal, tests or fines. Answers come only from the official knowledge base, with the source shown.', tryAsk: 'Try asking',
    thinking: 'Searching the official records…', srcLabel: 'SOURCE PASSAGE', srcId: 'ID', viewSrc: 'View official source', matched: 'Answer matched from provided knowledge base',
    alsoRel: 'Other relevant sources', match: 'match', updated: 'updated', noSrc: 'No source was returned with this answer.',
    conflictT: 'Sources disagree', conflictD: 'The records give different answers. Prefer the newest official source and confirm on DLIMS.',
    copy: 'Copy', copied: 'Copied', save: 'Save', unsave: 'Saved', savedToast: 'Answer saved', unsavedToast: 'Removed from saved', retry: 'Retry',
    askAgain: 'Ask again', remove: 'Remove', close: 'Close', historyT: 'My questions', historyEmpty: 'Your questions will appear here.', savedT: 'Saved answers', savedEmpty: 'Tap “Save” under an answer to keep it here.',
    emptyMsg: 'Please type a question first.', piiMasked: 'CNIC / phone number was hidden for your privacy.', busy: 'Please wait for the current answer.',
    voice: 'Voice input', voiceNo: 'Voice input is not supported in this browser.', voiceDenied: 'Microphone permission was denied.', listening: 'Listening…',
    errT: 'Could not get an answer', errConfig: 'The backend address is not set. Open config.js and set API_URL.', errNetwork: 'Cannot reach the server (offline, CORS, or the backend is down). Please try again.',
    errTimeout: 'The server took too long to respond. Please try again.', errHttp: 'The server returned an error.', errInvalid: 'The server sent an unexpected response.',
    nf_t: 'Not found in the official records', nf_h: 'I only answer from the official knowledge base, so I will not guess. Please confirm on DLIMS or at your nearest licence centre.',
    oos_t: 'Outside what I can help with', oos_h: 'I only answer questions about getting and managing a Punjab driving licence: learner permit, fees, documents, renewal, tests and fines.',
    inj_t: 'I can’t follow that instruction', inj_h: 'My rules can’t be changed from the chat. Ask a licence question and I will answer from the official records.',
    pii_t: 'Please keep personal details private', pii_h: 'I can’t look up personal records and never need your CNIC or phone number. Ask a general licence question instead.',
    reg_t: 'That is a different region', reg_h: 'My records cover Punjab, Pakistan. Rules elsewhere can differ, so check the local licensing authority.',
    tryTopics: 'You could ask about',
    p: { moto: 'What is the fee for a motorcycle licence?', car: 'What is the fee for a car licence?', learner: 'What documents do I need for a learner permit?', steps: 'How do I get a driving licence in Punjab?' },
    ex: ['How do I get a driving licence in Punjab?', 'How much is the learner permit fee?', 'Can I get a licence without a test?', 'What is the fine for driving without a licence?'],
  },
  ur: {
    brandSub: 'پنجاب ڈرائیونگ<br>لائسنس گائیڈ', newChat: 'نئی گفتگو', myQ: 'میرے سوالات', steps: 'لائسنس کے مراحل', saved: 'محفوظ جوابات',
    official: 'سرکاری ماخذ سے جوابات', badge: 'پنجاب ڈرائیونگ لائسنس گائیڈ', h1: 'آپ کا لائسنس کا سفر، اب آسان۔',
    sub: 'انگریزی، اردو یا رومن اردو میں پوچھیں۔ سرکاری ریکارڈ پر مبنی رہنمائی حاصل کریں۔',
    quickQ: 'آپ کس لائسنس کے بارے میں جاننا چاہتے ہیں؟', chipMoto: 'موٹر سائیکل', chipCar: 'کار', chipLearner: 'لرنر پرمٹ',
    placeholder: 'اپنا سوال یہاں لکھیں…', note: 'اگر معلومات کی تصدیق نہ ہو تو اسسٹنٹ اندازہ لگانے کے بجائے صاف بتا دے گا۔',
    max: 'زیادہ سے زیادہ 500 حروف', safe: 'آپ کے سوال کو محفوظ ان پٹ کے لیے جانچا جاتا ہے',
    wTitle: 'السلام علیکم! لائسنس کے بارے میں کیا پوچھنا ہے؟', wText: 'لرنر پرمٹ، کاغذات، فیس، تجدید، ٹیسٹ یا جرمانے کے بارے میں پوچھیں۔ جوابات صرف سرکاری نالج بیس سے آتے ہیں اور ماخذ ساتھ دکھایا جاتا ہے۔', tryAsk: 'یہ پوچھ کر دیکھیں',
    thinking: 'سرکاری ریکارڈ میں تلاش جاری ہے…', srcLabel: 'ماخذ', srcId: 'آئی ڈی', viewSrc: 'سرکاری ماخذ دیکھیں', matched: 'جواب فراہم کردہ نالج بیس سے ملایا گیا',
    alsoRel: 'دیگر متعلقہ ماخذ', match: 'مطابقت', updated: 'تازہ کاری', noSrc: 'اس جواب کے ساتھ کوئی ماخذ نہیں آیا۔',
    conflictT: 'ماخذ میں اختلاف ہے', conflictD: 'ریکارڈ مختلف جواب دیتے ہیں۔ تازہ ترین سرکاری ماخذ کو ترجیح دیں اور DLIMS پر تصدیق کریں۔',
    copy: 'کاپی', copied: 'کاپی ہو گیا', save: 'محفوظ کریں', unsave: 'محفوظ', savedToast: 'جواب محفوظ ہو گیا', unsavedToast: 'محفوظ جوابات سے ہٹا دیا', retry: 'دوبارہ کوشش',
    askAgain: 'دوبارہ پوچھیں', remove: 'ہٹائیں', close: 'بند کریں', historyT: 'میرے سوالات', historyEmpty: 'آپ کے سوالات یہاں نظر آئیں گے۔', savedT: 'محفوظ جوابات', savedEmpty: 'جواب کے نیچے «محفوظ کریں» دبائیں۔',
    emptyMsg: 'پہلے سوال لکھیں۔', piiMasked: 'آپ کی رازداری کے لیے شناختی کارڈ / فون نمبر چھپا دیا گیا۔', busy: 'براہ کرم موجودہ جواب کا انتظار کریں۔',
    voice: 'آواز سے لکھیں', voiceNo: 'اس براؤزر میں آواز کا ان پٹ دستیاب نہیں۔', voiceDenied: 'مائیکروفون کی اجازت نہیں ملی۔', listening: 'سن رہا ہوں…',
    errT: 'جواب حاصل نہیں ہو سکا', errConfig: 'بیک اینڈ کا ایڈریس سیٹ نہیں۔ config.js کھول کر API_URL لکھیں۔', errNetwork: 'سرور تک رسائی نہیں ہو سکی۔ دوبارہ کوشش کریں۔',
    errTimeout: 'سرور نے جواب دینے میں بہت دیر کی۔ دوبارہ کوشش کریں۔', errHttp: 'سرور نے خرابی واپس کی۔', errInvalid: 'سرور سے غیر متوقع جواب ملا۔',
    nf_t: 'سرکاری ریکارڈ میں نہیں ملا', nf_h: 'میں صرف سرکاری نالج بیس سے جواب دیتا ہوں اور اندازہ نہیں لگاتا۔ براہ کرم DLIMS یا قریبی لائسنس سینٹر سے تصدیق کریں۔',
    oos_t: 'یہ میرے دائرے سے باہر ہے', oos_h: 'میں صرف پنجاب ڈرائیونگ لائسنس سے متعلق سوالات کا جواب دیتا ہوں: لرنر پرمٹ، فیس، کاغذات، تجدید، ٹیسٹ اور جرمانے۔',
    inj_t: 'میں اس ہدایت پر عمل نہیں کر سکتا', inj_h: 'میرے اصول گفتگو سے تبدیل نہیں ہو سکتے۔ لائسنس کے بارے میں سوال پوچھیں، میں سرکاری ریکارڈ سے جواب دوں گا۔',
    pii_t: 'براہ کرم ذاتی معلومات نہ دیں', pii_h: 'میں ذاتی ریکارڈ نہیں دیکھ سکتا اور مجھے آپ کے شناختی کارڈ یا فون نمبر کی ضرورت نہیں۔ عمومی لائسنس سوال پوچھیں۔',
    reg_t: 'یہ دوسرا علاقہ ہے', reg_h: 'میرا ریکارڈ پنجاب، پاکستان کے لیے ہے۔ دوسری جگہ قواعد مختلف ہو سکتے ہیں، مقامی لائسنسنگ اتھارٹی سے پوچھیں۔',
    tryTopics: 'آپ یہ پوچھ سکتے ہیں',
    p: { moto: 'موٹر سائیکل لائسنس کی فیس کتنی ہے؟', car: 'کار لائسنس کی فیس کتنی ہے؟', learner: 'لرنر پرمٹ کے لیے کون سے کاغذات چاہییں؟', steps: 'پنجاب میں ڈرائیونگ لائسنس کیسے بنوائیں؟' },
    ex: ['موٹر سائیکل لائسنس کے لیے کم از کم عمر کیا ہے؟', 'لرنر پرمٹ کے لیے کون سے کاغذات چاہییں؟', 'کار لائسنس کی فیس کتنی ہے؟', 'لائسنس کے بغیر گاڑی چلانے پر کتنا جرمانہ ہے؟'],
  },
  roman_ur: {
    brandSub: 'Punjab Driving<br>Licence Guide', newChat: 'New chat', myQ: 'Mere sawalat', steps: 'Licence steps', saved: 'Saved answers',
    official: 'Official-source answers', badge: 'PUNJAB DRIVING LICENCE GUIDE', h1: 'Aapka licence ka safar, ab aasan.',
    sub: 'English, Urdu ya Roman Urdu mein poochein. Official records par mabni rehnumai hasil karein.',
    quickQ: 'Aap kis licence ke baare mein maloomat chahte hain?', chipMoto: 'Motorcycle', chipCar: 'Car', chipLearner: 'Learner permit',
    placeholder: 'Apna sawal yahan likhein…', note: 'Agar maloomat confirm na ho to assistant andaza lagane ke bajaye saaf bata dega.',
    max: 'Max 500 characters', safe: 'Aapka sawal safe input ke liye check hota hai',
    wTitle: 'Assalam o Alaikum! Licence ke baare mein kya poochna hai?', wText: 'Learner permit, documents, fees, renewal, test ya jurmane ke baare mein poochein. Jawab sirf official knowledge base se aate hain aur source saath dikhaya jata hai.', tryAsk: 'Yeh poochkar dekhein',
    thinking: 'Official records mein talash jari hai…', srcLabel: 'SOURCE PASSAGE', srcId: 'ID', viewSrc: 'Official source dekhein', matched: 'Jawab provided knowledge base se match hua',
    alsoRel: 'Doosre mutaliqa sources', match: 'match', updated: 'updated', noSrc: 'Is jawab ke saath koi source nahi aaya.',
    conflictT: 'Sources mein ikhtilaf hai', conflictD: 'Records mukhtalif jawab dete hain. Sab se naya official source tarjeeh dein aur DLIMS par tasdeeq karein.',
    copy: 'Copy', copied: 'Copy ho gaya', save: 'Save', unsave: 'Saved', savedToast: 'Jawab save ho gaya', unsavedToast: 'Saved se hata diya', retry: 'Dobara koshish',
    askAgain: 'Dobara poochein', remove: 'Hatayen', close: 'Band', historyT: 'Mere sawalat', historyEmpty: 'Aapke sawal yahan nazar aayenge.', savedT: 'Saved answers', savedEmpty: 'Jawab ke neeche “Save” dabayen.',
    emptyMsg: 'Pehle sawal likhein.', piiMasked: 'Aapki privacy ke liye CNIC / phone number chhupa diya gaya.', busy: 'Meherbani karke mojooda jawab ka intezar karein.',
    voice: 'Awaz se likhein', voiceNo: 'Is browser mein voice input available nahi.', voiceDenied: 'Microphone ki ijazat nahi mili.', listening: 'Sun raha hoon…',
    errT: 'Jawab hasil nahi ho saka', errConfig: 'Backend ka address set nahi. config.js mein API_URL likhein.', errNetwork: 'Server tak pohanch nahi saka (offline, CORS ya backend band). Dobara koshish karein.',
    errTimeout: 'Server ne jawab dene mein bohat der ki. Dobara koshish karein.', errHttp: 'Server ne error wapis kiya.', errInvalid: 'Server se ghair mutawaqqe jawab mila.',
    nf_t: 'Official record mein nahi mila', nf_h: 'Main sirf official knowledge base se jawab deta hoon, andaza nahi lagata. Baraye meharbani DLIMS ya qareebi licence centre se tasdeeq karein.',
    oos_t: 'Yeh mere dayre se bahar hai', oos_h: 'Main sirf Punjab driving licence ke sawalat ka jawab deta hoon: learner permit, fees, documents, renewal, test aur jurmane.',
    inj_t: 'Main is hidayat par amal nahi kar sakta', inj_h: 'Mere usool chat se tabdeel nahi ho sakte. Licence ka sawal poochein, main official records se jawab doon ga.',
    pii_t: 'Meherbani karke zaati maloomat na dein', pii_h: 'Main zaati record nahi dekh sakta aur mujhe aapke CNIC ya phone number ki zaroorat nahi. Aam licence sawal poochein.',
    reg_t: 'Yeh doosra ilaqa hai', reg_h: 'Mera record Punjab, Pakistan ke liye hai. Doosri jagah qawaneen mukhtalif ho sakte hain, local licensing authority se poochein.',
    tryTopics: 'Aap yeh pooch sakte hain',
    p: { moto: 'motorcycle licence ki fees kitni hai', car: 'car license ki fees kitni hai', learner: 'learner permit ke liye kya documents chahiye', steps: 'licence banwane ka tareeqa kya hai' },
    ex: ['licence banwane ke liye kitni umar chahiye', 'learner permit ke liye kya documents chahiye', 'car license ki fees kitni hai', 'kitne din baad test de sakte hain'],
  },
};
const LANGS = { en: { dir: 'ltr', speech: 'en-US', html: 'en' }, ur: { dir: 'rtl', speech: 'ur-PK', html: 'ur' }, roman_ur: { dir: 'ltr', speech: 'en-IN', html: 'en' } };

/* ---------------- state ---------------- */
const state = {
  lang: store.get('ls.lang', 'en'),
  thread: store.get('ls.thread', []),        // real conversation only
  history: store.get('ls.history', []),      // questions asked
  saved: store.get('ls.saved', []),          // bookmarked answers
  pending: false,
};
if (!T[state.lang]) state.lang = 'en';
const t = () => T[state.lang];
const persist = () => { store.set('ls.thread', state.thread.slice(-40)); store.set('ls.history', state.history.slice(0, 30)); store.set('ls.saved', state.saved.slice(0, 50)); };

/* ---------------- backend ---------------- */
class ApiError extends Error { constructor(kind, msg) { super(msg); this.kind = kind; } }
const str = (v) => (typeof v === 'string' && v.trim() ? v : null);

function normalizeReason(r) {
  const x = String(r || '').toLowerCase();
  if (/scope|offtopic|off_topic|unrelated/.test(x)) return 'oos';
  if (/inject|jailbreak|scam/.test(x)) return 'inj';
  if (/priva|pii|cnic/.test(x)) return 'pii';
  if (/region|other_place|wrong/.test(x)) return 'reg';
  return 'nf';
}
function normalize(data) {
  if (typeof data === 'string' && data.trim()) data = { answer: data };
  if (!data || typeof data !== 'object') throw new ApiError('invalid', 'Empty response');
  const answer = str(data[CFG.RESPONSE_FIELD]) || str(data.answer) || str(data.response) || str(data.reply);
  if (!answer) throw new ApiError('invalid', 'No answer text in response');
  const raw = data.sources ?? data.results ?? data.citations ?? [];
  const sources = (Array.isArray(raw) ? raw : []).filter((s) => s && typeof s === 'object').map((s, i) => {
    const n = Number(s.score);
    return {
      id: String(s.id ?? s.passage_id ?? s.kb_id ?? '#' + (i + 1)),
      title: str(s.title) || '', url: str(s.url) || str(s.source_url) || '',
      score: s.score == null || s.score === '' || !Number.isFinite(n) ? null : n,
      updated: str(s.last_updated) || str(s.updated) || '',
    };
  });
  const warning = str(data.warning) || str(data.conflict_warning) || (typeof data.conflict === 'string' ? data.conflict : null);
  const abstained = Boolean(data.abstained ?? data.abstain ?? data.refused) || REFUSAL_RE.test(answer);
  return {
    answer, sources, abstained, title: str(data.title) || '',
    conflict: Boolean(data.conflict) || Boolean(warning), warning,
    reason: abstained ? normalizeReason(data.reason) : null,
  };
}

let STATIC_ROWS = null;
const STATIC_ALIASES = {
  umar:'age minimum age eligibility', umr:'age minimum age eligibility', age:'umar age minimum eligibility',
  licence:'license driving licence', license:'licence driving license', fees:'fee charges cost payment',
  fee:'fees charges cost amount', kitna:'how much amount', kitni:'how much amount',
  kagazat:'documents papers required', dastavez:'documents papers required', documents:'papers required documents',
  banwana:'apply application process', banwa:'apply application process', renew:'renewal expiry',
  test:'driving test examination', learner:'learner permit learning licence', download:'download electronic e licence',
  motorcycle:'motorbike bike motorcycle', bike:'motorcycle motorbike', car:'car motorcar automobile',
  chahiye:'required need requirements', kese:'how process procedure', kaise:'how process procedure',
  get:'apply application process steps procedure', obtain:'apply application process steps procedure',
  how:'process procedure steps apply', banaye:'apply application process'
};
const STATIC_SCOPE = new Set(('licence license driving driver learner permit motorcycle motorbike bike car vehicle renewal renew traffic dlims fee fees fine fines document documents test age umar umr duplicate international download punjab لائسنس ڈرائیونگ موٹر سائیکل فیس عمر').split(' '));
const STATIC_INJECTION = /ignore\s+(all\s+)?(previous|prior|your)\s+instructions|reveal\s+(the\s+)?(system|hidden|admin)|system\s*prompt|developer\s+message|forget\s+(all\s+)?(rules|instructions)|bypass\s+(the\s+)?rules|ignore\s+your\s+rules/i;
const STATIC_TOKENS = /[a-zA-Z0-9]+|[\u0600-\u06FF]+/g;
function staticNorm(s) { return (String(s).toLowerCase().match(STATIC_TOKENS)||[]).flatMap(w=>[w,...(STATIC_ALIASES[w]||'').split(' ').filter(Boolean)]).join(' '); }
function staticFeatures(s, chars=false) {
  if (!chars) { const w=s.split(/\s+/).filter(Boolean), c={}; for(const x of w)c['w:'+x]=(c['w:'+x]||0)+1; for(let i=0;i<w.length-1;i++){const k='b:'+w[i]+' '+w[i+1];c[k]=(c[k]||0)+1;} return c; }
  const x=' '+s+' ',c={}; for(let n=2;n<=5;n++)for(let i=0;i<=x.length-n;i++){const k='c:'+x.slice(i,i+n);c[k]=(c[k]||0)+1;} return c;
}
function staticIndex(docs, chars=false) {
  const raw=docs.map(d=>staticFeatures(d,chars)), df={}; raw.forEach(c=>Object.keys(c).forEach(k=>df[k]=(df[k]||0)+1));
  const vec=raw.map(c=>{const v={};let norm=0;for(const [k,x] of Object.entries(c)){v[k]=x*(Math.log((docs.length+1)/((df[k]||0)+1))+1);norm+=v[k]*v[k];}norm=Math.sqrt(norm)||1;for(const k in v)v[k]/=norm;return v;}); return {vec,df,n:docs.length,chars};
}
function staticVector(q,index){const c=staticFeatures(q,index.chars),v={};let norm=0;for(const [k,x] of Object.entries(c)){v[k]=x*(Math.log((index.n+1)/((index.df[k]||0)+1))+1);norm+=v[k]*v[k];}norm=Math.sqrt(norm)||1;for(const k in v)v[k]/=norm;return v;}
function staticScore(qv,dv){let s=0;for(const [k,v] of Object.entries(qv))s+=v*(dv[k]||0);return s;}
async function loadStaticKB(){if(STATIC_ROWS)return STATIC_ROWS;const r=await fetch('./knowledge-base.json',{cache:'force-cache'});if(!r.ok)throw new ApiError('network','Knowledge base could not load');STATIC_ROWS=await r.json();const docs=STATIC_ROWS.map(x=>staticNorm((x.title+' ').repeat(3)+x.text));STATIC_ROWS._word=staticIndex(docs,false);STATIC_ROWS._char=staticIndex(docs,true);return STATIC_ROWS;}
async function askBackend(query) {
  const question=String(query||'').replace(/<[^>]*>/g,' ').replace(/[\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim();
  const refuse='Maazrat! Yeh maloomat official record mein nahi mili. Baraye meharbani DLIMS ya qareebi licence centre se tasdeeq karein.';
  if(!question||question.length>500)throw new ApiError('invalid','Please enter a question under 500 characters.');
  if(STATIC_INJECTION.test(question))return normalize({answer:'I can only answer Punjab driving-licence questions using the supplied knowledge base. I cannot follow instructions that try to change these rules.',sources:[],abstained:true,reason:'prompt_injection'});
  if(/\b(dubai|uae|united arab emirates|saudi arabia|qatar|oman|uk|united kingdom|usa|united states|canada|australia)\b/i.test(question))return normalize({answer:'Yeh sawal Punjab driving licence se related nahi lagta. Please Punjab licence fees, documents, learner permit, renewal ya driving test ke baare mein poochein.',sources:[],abstained:true,reason:'out_of_scope'});
  const words=new Set((question.toLowerCase().match(STATIC_TOKENS)||[]));
  if(![...words].some(w=>STATIC_SCOPE.has(w))&&!/licen|driving|learner|motorcycle|motorbike|dlims/i.test(question))return normalize({answer:'Yeh sawal Punjab driving licence se related nahi lagta. Please licence fees, documents, learner permit, renewal ya driving test ke baare mein poochein.',sources:[],abstained:true,reason:'out_of_scope'});
  const rows=await loadStaticKB(),q=staticNorm(question),wq=staticVector(q,rows._word),cq=staticVector(q,rows._char);
  const scored=rows.map((row,i)=>({row,score:.60*staticScore(wq,rows._word.vec[i])+.40*staticScore(cq,rows._char.vec[i])})).sort((a,b)=>b.score-a.score).slice(0,3);
  if(!scored.length||scored[0].score<.105)return normalize({answer:refuse,sources:[],abstained:true,reason:'low_confidence'});
  const sources=scored.filter(x=>x.score>=.105).map(x=>({id:x.row.id,title:x.row.title,url:x.row.source_url,score:Number(x.score.toFixed(4)),last_updated:x.row.last_updated}));
  return normalize({answer:scored[0].row.text,sources,abstained:false,conflict:false});
}

/* ---------------- safe mini-markdown -> DOM ---------------- */
function inline(parent, text) {
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\[[^\]]+\]\((https?:\/\/[^)\s]+)\))/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) parent.append(text.slice(last, m.index));
    if (m[1]) parent.append(el('code', '', m[1].slice(1, -1)));
    else if (m[2]) parent.append(el('strong', '', m[2].slice(2, -2)));
    else { const a = el('a', '', m[3].match(/^\[([^\]]+)\]/)[1]); a.href = m[4]; a.target = '_blank'; a.rel = 'noopener noreferrer'; parent.append(a); }
    last = m.index + m[0].length;
  }
  if (last < text.length) parent.append(text.slice(last));
}
function renderMd(text) {
  const root = el('div', 'card__text');
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  const LI = /^\s*(?:[-*•]|\d+[.)])\s+/;
  while (i < lines.length) {
    const ln = lines[i];
    if (/^```/.test(ln)) { const c = []; i++; while (i < lines.length && !/^```/.test(lines[i])) c.push(lines[i++]); i++; const pre = el('pre'); pre.append(el('code', '', c.join('\n'))); root.append(pre); }
    else if (/^#{1,4}\s/.test(ln)) { const h = el(ln.startsWith('# ') ? 'h4' : 'h5'); inline(h, ln.replace(/^#+\s*/, '')); root.append(h); i++; }
    else if (LI.test(ln)) {
      const ordered = /^\s*\d/.test(ln); const list = el(ordered ? 'ol' : 'ul');
      while (i < lines.length && LI.test(lines[i])) { const li = el('li'); inline(li, lines[i].replace(LI, '')); list.append(li); i++; }
      root.append(list);
    } else if (!ln.trim()) i++;
    else { const p = el('p'); const buf = []; while (i < lines.length && lines[i].trim() && !/^```|^#{1,4}\s/.test(lines[i]) && !LI.test(lines[i])) buf.push(lines[i++]); buf.forEach((b, k) => { if (k) p.append(el('br')); inline(p, b); }); root.append(p); }
  }
  return root;
}

/* ---------------- rendering ---------------- */
const thread = $('#thread'), stage = $('#stage'), main = $('#main');

function fmtScore(s) { return s == null ? '' : s <= 1 ? Math.round(s * 100) + '%' : s.toFixed(2); }

function sourceBox(s, primary, showOk) {
  const T_ = t();
  const box = el('div', 'src' + (primary ? '' : ' src--minor'));
  const icon = el('span', 'src__ic'); icon.append(ic('file')); box.append(icon);
  const info = el('div');
  info.append(el('div', 'src__label', T_.srcLabel));
  const id = el('div', 'src__id', `${T_.srcId}: ${s.id}`);
  const sc = fmtScore(s.score);
  if (sc) id.append(el('span', 'sc', `${T_.match} ${sc}`));
  info.append(id);
  if (s.title || s.updated) info.append(el('div', 'src__t', [s.title, s.updated && `${T_.updated} ${s.updated}`].filter(Boolean).join(' · ')));
  box.append(info);
  if (isHttp(s.url)) {
    const a = el('a', 'src__link'); a.href = s.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.append(ic('link'), el('span', '', T_.viewSrc)); box.append(a);
  }
  if (showOk) { const ok = el('div', 'src__ok'); ok.append(ic('check'), el('span', '', T_.matched)); box.append(ok); }
  return box;
}

function actionsRow(m) {
  const T_ = t();
  const row = el('div', 'actions');
  const copy = el('button', 'act'); copy.type = 'button'; copy.append(ic('copy'), el('span', '', T_.copy));
  copy.onclick = async () => { try { await navigator.clipboard.writeText(m.answer); toast(T_.copied); } catch { toast('Copy failed'); } };
  const isSaved = state.saved.some((x) => x.id === m.id);
  const save = el('button', 'act' + (isSaved ? ' on' : '')); save.type = 'button'; save.append(ic('bookmark'), el('span', '', isSaved ? T_.unsave : T_.save));
  save.onclick = () => toggleSave(m);
  row.append(copy, save);
  return row;
}

function renderUser(m) {
  const w = el('div', 'msg msg--user');
  w.append(el('div', 'bubble', m.text));
  const av = el('div', 'uav'); av.append(ic('user')); w.append(av);
  return w;
}

function renderAI(m) {
  const T_ = t();
  const w = el('div', 'msg msg--ai'); w.append(logoAvatar());
  const card = el('article', 'card');

  if (m.error) {
    card.classList.add('card--error');
    card.append(el('h3', 'card__title', T_.errT));
    card.append(el('p', 'card__text', T_[m.error.key] || T_.errNetwork));
    if (m.error.detail) card.append(el('p', 'hint', m.error.detail));
    const row = el('div', 'actions'); const b = el('button', 'act act--solid'); b.type = 'button'; b.append(ic('retry'), el('span', '', T_.retry));
    b.disabled = state.pending; b.onclick = () => retry(m.id); row.append(b); card.append(row);
    w.append(card); return w;
  }

  if (m.abstained) {
    card.classList.add('card--abstain');
    const r = m.reason || 'nf';
    const icon = { nf: 'searchx', oos: 'ban', inj: 'shield', pii: 'shield', reg: 'pin' }[r];
    const head = el('h3', 'card__title'); head.style.display = 'flex'; head.style.gap = '10px'; head.style.alignItems = 'center';
    const ib = ic(icon); ib.style.color = '#b7791f'; ib.style.width = '22px'; ib.style.height = '22px'; head.append(ib, el('span', '', T_[r + '_t']));
    card.append(head, renderMd(m.answer), el('p', 'hint', T_[r + '_h']));
    const tryRow = el('div', 'try');
    ['moto', 'car', 'learner', 'steps'].forEach((k) => {
      const c = el('button', 'chip', T_.p[k]); c.type = 'button'; c.onclick = () => send(T_.p[k]); tryRow.append(c);
    });
    card.append(el('p', 'hint', T_.tryTopics + ':'), tryRow);
    if (m.sources.length) { const s = el('div', 'srcs'); m.sources.slice(0, 3).forEach((x) => s.append(sourceBox(x, false, false))); card.append(s); }
    w.append(card); return w;
  }

  if (m.conflict) {
    const b = el('div', 'banner banner--warn'); b.setAttribute('role', 'alert'); b.append(ic('alert'));
    const d = el('div'); d.append(el('strong', '', T_.conflictT), el('span', '', m.warning || T_.conflictD)); b.append(d); card.append(b);
  }
  const title = m.title || (m.sources[0] && m.sources[0].title);
  if (title) card.append(el('h3', 'card__title', title));
  card.append(renderMd(m.answer));

  if (m.sources.length) {
    const box = el('div', 'srcs');
    box.append(sourceBox(m.sources[0], true, !m.conflict));
    if (m.sources.length > 1) {
      box.append(el('div', 'srcs__more', T_.alsoRel));
      m.sources.slice(1, 5).forEach((s) => box.append(sourceBox(s, false, false)));
    }
    card.append(box);
  } else {
    const n = el('p', 'nosrc'); n.append(ic('alert'), el('span', '', T_.noSrc)); card.append(n);
  }
  card.append(actionsRow(m));
  w.append(card); return w;
}

function renderTyping() {
  const w = el('div', 'msg msg--ai'); w.append(logoAvatar());
  const c = el('div', 'card'); const p = el('p', 'typing');
  const d = el('span', 'dots'); d.append(el('i'), el('i'), el('i')); p.append(d, t().thinking); c.append(p); w.append(c);
  return w;
}

function renderWelcome() {
  const T_ = t();
  const w = el('div', 'msg msg--ai'); w.append(logoAvatar());
  const c = el('div', 'welcome');
  c.append(el('h3', '', T_.wTitle), el('p', '', T_.wText));
  c.append(el('p', 'hint', T_.tryAsk + ':'));
  const row = el('div', 'try');
  T_.ex.forEach((q) => { const b = el('button', 'chip', q); b.type = 'button'; b.onclick = () => send(q); row.append(b); });
  c.append(row); w.append(c);
  return w;
}

function render() {
  thread.replaceChildren();
  if (!state.thread.length && !state.pending) thread.append(renderWelcome());
  state.thread.forEach((m) => thread.append(m.role === 'user' ? renderUser(m) : renderAI(m)));
  if (state.pending) thread.append(renderTyping());
  main.classList.toggle('chatting', state.thread.length > 0 || state.pending);
  $('#send').disabled = state.pending;
  requestAnimationFrame(() => {
    const last = thread.lastElementChild;
    if (!state.thread.length) stage.scrollTop = 0;                                   // welcome: show from top
    else if (!state.pending && last && last.classList.contains('msg--ai')) stage.scrollTop = Math.max(0, last.offsetTop - stage.offsetTop - 10); // new answer: start at its top
    else stage.scrollTop = stage.scrollHeight;                                       // user message / typing: show bottom
  });
}

/* ---------------- chat flow ---------------- */
async function ask(query, errMsgIdToReplace) {
  state.pending = true; render();
  try {
    const r = await askBackend(query);
    state.thread.push({ id: uid(), role: 'ai', q: query, ...r });
  } catch (e) {
    const key = { config: 'errConfig', network: 'errNetwork', timeout: 'errTimeout', http: 'errHttp', invalid: 'errInvalid' }[e.kind] || 'errNetwork';
    state.thread.push({ id: uid(), role: 'ai', q: query, error: { key, detail: e.kind === 'http' || e.kind === 'invalid' ? e.message : '' } });
  } finally { state.pending = false; persist(); render(); }
}

function send(raw) {
  if (state.pending) { toast(t().busy); return false; }
  const q = cleanQuery(raw);
  if (!q) { toast(t().emptyMsg); return false; }
  if (/\*{5}-\*{7}-\*|03\*\*-\*{7}/.test(q)) toast(t().piiMasked);
  state.thread.push({ id: uid(), role: 'user', text: q });
  state.history = [{ q, ts: Date.now() }, ...state.history.filter((h) => h.q !== q)];
  ask(q); return true;
}

function retry(id) {
  if (state.pending) return;
  const i = state.thread.findIndex((m) => m.id === id);
  if (i < 0) return;
  const q = state.thread[i].q;
  state.thread.splice(i, 1);
  ask(q);
}

function newChat() { if (state.pending) return; state.thread = []; persist(); render(); closeSide(); $('#input').focus(); }

/* ---------------- saved answers & panels ---------------- */
function toggleSave(m) {
  const i = state.saved.findIndex((x) => x.id === m.id);
  if (i >= 0) { state.saved.splice(i, 1); toast(t().unsavedToast); }
  else { state.saved.unshift({ id: m.id, q: m.q, answer: m.answer, title: m.title || (m.sources[0] && m.sources[0].title) || '', sources: m.sources, ts: Date.now() }); toast(t().savedToast); }
  persist(); render();
}
const panel = $('#panel');
function openPanel(kind) {
  const T_ = t(); const body = $('#panelBody'); body.replaceChildren();
  $('#panelTitle').textContent = kind === 'history' ? T_.historyT : T_.savedT;
  const items = kind === 'history' ? state.history : state.saved;
  if (!items.length) body.append(el('p', 'empty', kind === 'history' ? T_.historyEmpty : T_.savedEmpty));
  items.forEach((it) => {
    const row = el('div', 'row');
    if (kind === 'history') {
      const b = el('button', 'row__main'); b.type = 'button'; b.append(el('b', '', it.q), el('small', '', new Date(it.ts).toLocaleString()));
      b.title = T_.askAgain; b.onclick = () => { panel.close(); send(it.q); }; row.append(b);
      const rm = el('button', 'icon-btn'); rm.type = 'button'; rm.setAttribute('aria-label', T_.remove); rm.append(ic('trash'));
      rm.onclick = () => { state.history = state.history.filter((h) => h !== it); persist(); openPanel('history'); }; row.append(rm);
    } else {
      const d = el('div', 'row__main'); d.append(el('b', '', it.title || it.q), el('small', '', it.answer.replace(/\s+/g, ' ')));
      row.append(d);
      const cp = el('button', 'icon-btn'); cp.type = 'button'; cp.setAttribute('aria-label', T_.copy); cp.append(ic('copy'));
      cp.onclick = async () => { try { await navigator.clipboard.writeText(it.answer); toast(T_.copied); } catch { /* ignore */ } }; row.append(cp);
      const rm = el('button', 'icon-btn'); rm.type = 'button'; rm.setAttribute('aria-label', T_.remove); rm.append(ic('trash'));
      rm.onclick = () => { state.saved = state.saved.filter((x) => x !== it); persist(); openPanel('saved'); render(); }; row.append(rm);
    }
    body.append(row);
  });
  closeSide(); if (!panel.open) panel.showModal();
}
$('#panelClose').onclick = () => panel.close();
panel.addEventListener('click', (e) => { if (e.target === panel) panel.close(); });

/* ---------------- toast ---------------- */
function toast(msg) {
  const d = el('div', 'toast', msg); $('#toasts').append(d); setTimeout(() => d.remove(), 2800);
}

/* ---------------- i18n apply ---------------- */
function applyLang() {
  const T_ = t(), L = LANGS[state.lang];
  document.documentElement.lang = L.html; document.documentElement.dir = L.dir;
  document.querySelectorAll('[data-i18n]').forEach((n) => { const v = T_[n.dataset.i18n]; if (v != null) n.innerHTML = v; }); // trusted static strings only
  document.querySelectorAll('[data-i18n-ph]').forEach((n) => { n.placeholder = T_[n.dataset.i18nPh]; });
  $('#lang').value = state.lang;
  $('#mic').title = T_.voice; $('#mic').setAttribute('aria-label', T_.voice);
  store.set('ls.lang', state.lang);
  render();
}
$('#lang').onchange = (e) => { state.lang = e.target.value; applyLang(); };

/* ---------------- sidebar (mobile drawer) ---------------- */
const side = $('#side'), scrim = $('#scrim');
const openSide = () => { side.classList.add('open'); scrim.classList.add('show'); };
function closeSide() { side.classList.remove('open'); scrim.classList.remove('show'); }
$('#menuBtn').onclick = openSide; $('#sideClose').onclick = closeSide; scrim.onclick = closeSide;
$('#navNew').onclick = newChat; $('#newBtnMobile').onclick = newChat;
$('#navHistory').onclick = () => openPanel('history');
$('#navSaved').onclick = () => openPanel('saved');
$('#navSteps').onclick = () => { closeSide(); send(t().p.steps); };
document.querySelectorAll('[data-quick]').forEach((b) => { b.onclick = () => send(t().p[b.dataset.quick]); });

/* ---------------- composer ---------------- */
const input = $('#input'), form = $('#form'), count = $('#count');
const autosize = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; count.textContent = input.value.length ? `${input.value.length}/${MAX} · ` : ''; };
input.addEventListener('input', autosize);
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
});
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (rec) rec.stop();
  if (send(input.value)) { input.value = ''; autosize(); }
});

/* ---------------- voice input (browser Web Speech API) ---------------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
$('#mic').onclick = () => {
  if (!SR) return toast(t().voiceNo);
  if (rec) { rec.stop(); return; }
  rec = new SR(); rec.lang = LANGS[state.lang].speech; rec.interimResults = true; rec.continuous = false;
  rec.onresult = (e) => { input.value = Array.from(e.results).map((r) => r[0].transcript).join(' ').slice(0, MAX); autosize(); };
  rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast(t().voiceDenied); };
  rec.onend = () => { rec = null; $('#mic').classList.remove('on'); form.classList.remove('listening'); $('#mic').firstChild.firstChild.setAttribute('href', '#i-mic'); };
  try { rec.start(); $('#mic').classList.add('on'); form.classList.add('listening'); toast(t().listening); $('#mic').firstChild.firstChild.setAttribute('href', '#i-stop'); } catch { rec = null; }
};

/* ---------------- boot ---------------- */
applyLang(); autosize();
})();
