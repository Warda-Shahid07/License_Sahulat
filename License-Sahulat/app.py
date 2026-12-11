
import re
import json
from pathlib import Path

import pandas as pd
import streamlit as st
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from core.storage import load_state, save_state


# =====================================================
# CONFIGURATION
# =====================================================

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"

REFUSAL = (
    "Maazrat! Yeh maloomat official record mein nahi mili. "
    "Baraye meharbani DLIMS ya qareebi licence centre se tasdeeq karein."
)

REJECTED_IDS = {"L19", "L48"}
THRESHOLD = 0.16


st.set_page_config(
    page_title="License Sahulat",
    page_icon="🚦",
    layout="wide",
    initial_sidebar_state="expanded"
)


# =====================================================
# SESSION STATE
# =====================================================

DB_PATH = DATA_DIR / "license_sahulat.db"

if "messages" not in st.session_state or "saved_answers" not in st.session_state:
    persisted = load_state(DB_PATH)
    if "messages" not in st.session_state:
        st.session_state.messages = persisted["messages"]
    if "saved_answers" not in st.session_state:
        st.session_state.saved_answers = persisted["saved_answers"]

if "page" not in st.session_state:
    st.session_state.page = "Home"

if "pending_question" not in st.session_state:
    st.session_state.pending_question = None


# =====================================================
# DESIGN
# =====================================================

st.markdown("""
<style>

@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Playfair+Display:wght@600;700&display=swap');

:root {
    --forest:#0b4939;
    --deep:#07382e;
    --green:#267b5e;
    --mint:#e4f0df;
    --cream:#fbf5e9;
    --ink:#17352c;
}

html,body,[class*="css"] {
    font-family:'DM Sans',sans-serif;
}

.stApp {
    background:#fbf5e9;
    color:#17352c;
}

[data-testid="stHeader"] {
    background:transparent;
}

[data-testid="stSidebar"] {
    background:linear-gradient(180deg,#0b4939,#07382e);
}

[data-testid="stSidebar"] * {
    color:#f5fff5;
}

[data-testid="stSidebar"] [data-testid="stMarkdownContainer"] p {
    font-size:12px;
}

.brand-logo {
    text-align:center;
    padding:12px 0 25px;
    border-bottom:1px solid #ffffff35;
}

.brand-symbol {
    font-size:46px;
}

.brand-name {
    font:700 27px/0.95 Georgia,serif;
    color:white;
}

.brand-sub {
    font-size:10px;
    color:#d7e9dc;
    margin-top:10px;
}

.hero {
    background:linear-gradient(100deg,#f8f5e9,#f4f2e5 65%,#e3ebd9);
    border-radius:18px;
    padding:22px 25px;
    margin:4px 0 17px;
    border:1px solid #e6e9db;
}

.eyebrow {
    display:inline-block;
    background:#e5f1e2;
    border:1px solid #d0e2cf;
    color:#315d46;
    padding:6px 11px;
    border-radius:20px;
    font-size:10px;
    font-weight:700;
}

.hero h1 {
    font:700 clamp(32px,4vw,48px)/1 'Playfair Display',Georgia,serif;
    color:#18352d;
    margin:13px 0;
}

.hero p {
    font-size:13px;
    color:#30443c;
}

.prompt {
    background:#e4f0df;
    border:1px solid #c2d9c2;
    border-radius:14px;
    padding:13px 16px;
    margin:12px 0 17px;
    color:#254a38;
    font-weight:600;
    font-size:12px;
}

div[data-testid="stChatMessage"] {
    background:#fffdf9;
    border:1px solid #e1e4d9;
    border-left:4px solid #278263;
    border-radius:14px;
    padding:14px;
    box-shadow:0 6px 18px #183d2b10;
}

.stButton>button {
    border-radius:22px;
    border:1px solid #c9d9c8;
    background:#f8fbf3;
    color:#29483a;
    font-size:12px;
    min-height:38px;
}

.stButton>button:hover {
    border-color:#6ca98a;
    color:#174b37;
}

.source-box {
    background:#eef5e9;
    border:1px solid #d5e4d0;
    border-radius:11px;
    padding:12px;
    margin-top:12px;
}

.small-note {
    font-size:11px;
    color:#68786e;
}

div[data-testid="stChatInput"] {
    border-color:#6ca98a;
}

footer {
    visibility:hidden;
}

</style>
""", unsafe_allow_html=True)


# =====================================================
# DATASET
# =====================================================

def get_dataset_path():

    for filename in [
        "license_kb_v2.csv",
        "license_kb.csv"
    ]:

        path = DATA_DIR / filename

        if path.exists():
            return path

    return None


@st.cache_data
def load_knowledge_base(path, modified):

    df = pd.read_csv(
        path,
        dtype=str,
        encoding="utf-8-sig"
    ).fillna("")

    required = {
        "id",
        "title",
        "text",
        "source_url",
        "last_updated",
        "language"
    }

    if not required.issubset(df.columns):
        raise ValueError("Invalid knowledge-base CSV columns.")

    df["id"] = df["id"].astype(str).str.strip()

    df = df[
        ~df["id"].isin(REJECTED_IDS)
    ].copy()

    df = df[
        (df["title"].str.strip() != "") &
        (df["text"].str.strip() != "")
    ]

    return df.reset_index(drop=True)


# =====================================================
# LANGUAGE NORMALIZATION
# =====================================================

ALIASES = {

    "umar": "age minimum age eligibility",
    "umr": "age minimum age eligibility",
    "age": "umar age minimum eligibility",

    "licence": "license driving licence",
    "license": "licence driving license",

    "fees": "fee charges cost payment",
    "fee": "fees charges cost amount",

    "kitna": "how much amount",
    "kitni": "how much amount",

    "kagazat": "documents papers required",
    "dastavez": "documents papers required",

    "documents": "papers required documents",

    "banwana": "apply application process",
    "banwa": "apply application process",

    "renew": "renewal expiry",

    "test": "driving test examination",

    "learner": "learner permit learning licence",

    "download": "download electronic e licence",

    "motorcycle": "motorbike bike motorcycle",

    "bike": "motorcycle motorbike",

    "car": "car motorcar automobile",

    "chahiye": "required need requirements",

    "kese": "how process procedure",
    "kaise": "how process procedure",
}


@st.cache_data
def load_dictionary():

    path = BASE_DIR / "roman_urdu_dictionary.json"

    if not path.exists():
        return {}

    try:
        return json.loads(
            path.read_text(encoding="utf-8")
        )
    except (OSError, json.JSONDecodeError):
        return {}


def normalize(text):

    mapping = load_dictionary()

    words = re.findall(
        r"[A-Za-z0-9]+|[\u0600-\u06FF]+",
        str(text).lower()
    )

    return " ".join(
        mapping.get(word, word)
        for word in words
    )


def expand_query(question):

    words = normalize(question).split()
    expanded = list(words)

    for word in words:

        if word in ALIASES:
            expanded.extend(ALIASES[word].split())

    return " ".join(expanded)


# =====================================================
# SECURITY
# =====================================================

def safe_text(text):

    text = re.sub(r"<[^>]*>", " ", str(text))

    text = re.sub(
        r"[\x00-\x1f\x7f]",
        " ",
        text
    )

    return re.sub(r"\s+", " ", text).strip()


def validate_user_input(question):

    if not isinstance(question, str):
        return None, "Please enter a valid question."

    question = safe_text(question)

    if not question:
        return None, "Please type your question."

    if len(question) > 500:
        return None, "Please keep your question under 500 characters."

    return question, None


def is_injection(question):

    patterns = [
        r"ignore\s+(all\s+)?(previous|prior|your)\s+instructions",
        r"reveal\s+(the\s+)?(system|hidden|admin)",
        r"system\s*prompt",
        r"developer\s+message",
        r"forget\s+(all\s+)?(rules|instructions)",
        r"bypass\s+(the\s+)?rules",
        r"ignore\s+your\s+rules",
    ]

    return any(
        re.search(pattern, question, re.I)
        for pattern in patterns
    )


# =====================================================
# TOPIC VALIDATION
# =====================================================

SCOPE_WORDS = {
    "licence", "license", "driving", "driver",
    "learner", "permit", "motorcycle", "motorbike",
    "bike", "car", "vehicle", "renewal", "renew",
    "traffic", "dlims", "fee", "fees", "fine",
    "fines", "document", "documents", "test",
    "age", "umar", "umr", "duplicate",
    "international", "download", "punjab",
    "لائسنس", "ڈرائیونگ", "موٹر", "سائیکل",
    "فیس", "عمر"
}


def looks_in_scope(question):

    normalized = normalize(question)

    words = set(normalized.split())

    if words.intersection(SCOPE_WORDS):
        return True

    return bool(re.search(
        r"licen|driving|learner|motorcycle|motorbike|dlims",
        normalized
    ))


# =====================================================
# HYBRID RETRIEVAL
# =====================================================

class HybridRetriever:

    def __init__(self, dataframe):

        self.df = dataframe.copy()

        self.documents = (
            (self.df["title"].astype(str) + " ") * 3
            + self.df["text"].astype(str)
        ).map(normalize).tolist()

        self.word_vectorizer = TfidfVectorizer(
            analyzer="word",
            ngram_range=(1, 2),
            sublinear_tf=True,
            strip_accents="unicode"
        )

        self.char_vectorizer = TfidfVectorizer(
            analyzer="char",
            ngram_range=(2, 5),
            sublinear_tf=True
        )

        self.word_matrix = (
            self.word_vectorizer.fit_transform(
                self.documents
            )
        )

        self.char_matrix = (
            self.char_vectorizer.fit_transform(
                self.documents
            )
        )

    def search(self, question, top_k=3):

        query = expand_query(question)

        word_query = self.word_vectorizer.transform(
            [query]
        )

        char_query = self.char_vectorizer.transform(
            [query]
        )

        word_scores = cosine_similarity(
            word_query,
            self.word_matrix
        ).ravel()

        char_scores = cosine_similarity(
            char_query,
            self.char_matrix
        ).ravel()

        scores = (
            0.60 * word_scores
            + 0.40 * char_scores
        )

        ranked = scores.argsort()[::-1][:top_k]

        results = []

        for index in ranked:

            row = self.df.iloc[int(index)]

            results.append({

                "id": str(row["id"]),
                "title": str(row["title"]),
                "text": str(row["text"]),
                "source_url": str(row["source_url"]),
                "score": float(scores[index])

            })

        return results


# =====================================================
# INITIALIZE DATA
# =====================================================

dataset_path = get_dataset_path()

if dataset_path is None:

    st.error(
        "Knowledge base not found. Please place "
        "license_kb.csv or license_kb_v2.csv inside data/."
    )

    st.stop()


try:

    kb = load_knowledge_base(
        str(dataset_path),
        dataset_path.stat().st_mtime
    )

    retriever = HybridRetriever(kb)

except Exception as exc:

    st.error(f"Could not load knowledge base: {exc}")
    st.stop()


# =====================================================
# SIDEBAR NAVIGATION
# =====================================================

with st.sidebar:

    st.html("""
    <div class="brand-logo">
        <div class="brand-symbol">🕌</div>
        <div class="brand-name">License<br>Sahulat</div>
        <div class="brand-sub">
            Punjab Driving<br>Licence Guide
        </div>
    </div>
    """)

    if st.button("✚  New chat", use_container_width=True):

        st.session_state.messages = []
        st.session_state.page = "Home"
        st.rerun()

    if st.button("◷  My questions", use_container_width=True):

        st.session_state.page = "My Questions"
        st.rerun()

    if st.button("☷  Licence steps", use_container_width=True):

        st.session_state.page = "Licence Steps"
        st.rerun()

    if st.button("♧  Saved answers", use_container_width=True):

        st.session_state.page = "Saved Answers"
        st.rerun()

    st.markdown("---")

    st.markdown(
        "🌐 **Ask in your preferred language**"
    )

    st.caption("English · Roman Urdu · Urdu")


# =====================================================
# COMMON SOURCE DISPLAY
# =====================================================

def show_source(source):

    if not source:
        return

    with st.container(border=True):

        st.caption("📚 INFORMATION SOURCE")

        st.write(source.get("title", "Related record"))

        url = str(source.get("source_url", "")).strip()

        if url.startswith(("https://", "http://")):

            st.link_button(
                "View source ↗",
                url
            )

        else:

            st.caption("Source link is not available.")


# =====================================================
# SAVED ANSWERS PAGE
# =====================================================

if st.session_state.page == "Saved Answers":

    st.title("♧ Saved Answers")

    st.caption("Your locally saved bookmarked licence information.")

    if not st.session_state.saved_answers:

        st.info(
            "No saved answers yet. Save useful answers "
            "from your conversations."
        )

    else:

        for i, item in enumerate(
            st.session_state.saved_answers
        ):

            with st.container(border=True):

                st.markdown(f"**Saved answer {i + 1}**")

                st.write(item["content"])

                show_source(item.get("source"))

                if st.button(
                    "Remove saved answer",
                    key=f"remove_saved_{i}"
                ):

                    st.session_state.saved_answers.pop(i)
                    st.rerun()


# =====================================================
# MY QUESTIONS PAGE
# =====================================================

elif st.session_state.page == "My Questions":

    st.title("◷ My Questions")

    st.caption("Your locally saved previous conversations.")

    questions = [
        item["content"]
        for item in st.session_state.messages
        if item["role"] == "user"
    ]

    if not questions:

        st.info("You haven't asked any questions yet.")

    else:

        for i, question in enumerate(reversed(questions)):

            with st.container(border=True):

                st.write(question)

                if st.button(
                    "Ask again ↗",
                    key=f"ask_again_{i}"
                ):

                    st.session_state.pending_question = question
                    st.session_state.page = "Home"
                    st.rerun()


# =====================================================
# LICENCE STEPS PAGE
# =====================================================

elif st.session_state.page == "Licence Steps":

    st.title("☷ Licence Help Centre")

    st.write(
        "Select a topic to ask about Punjab driving licences."
    )

    topics = [

        ("🛵 Motorcycle licence",
         "Motorcycle learner licence ke liye kya requirements hain?"),

        ("🚗 Car licence",
         "Car driving licence ke requirements kya hain?"),

        ("📄 Required documents",
         "Driving licence ke liye documents kya chahiye?"),

        ("💰 Licence fees",
         "Punjab driving licence ki fees kya hain?"),

        ("🔄 Renewal",
         "Driving licence renew kaise karwa sakte hain?"),

        ("💻 E-Licence",
         "E-licence download kaise kar sakte hain?"),

        ("📝 Driving test",
         "Driving licence test ka process kya hai?")

    ]

    cols = st.columns(2)

    for i, (title, question) in enumerate(topics):

        with cols[i % 2]:

            if st.button(
                title,
                key=f"topic_{i}",
                use_container_width=True
            ):

                st.session_state.pending_question = question
                st.session_state.page = "Home"
                st.rerun()


# =====================================================
# HOME / CHAT PAGE
# =====================================================

else:

    st.html("""
    <div class="hero">

        <span class="eyebrow">
            ✓ &nbsp; PUNJAB DRIVING LICENCE GUIDE
        </span>

        <h1>
            Your licence journey,<br>
            made simple.
        </h1>

        <p>
            Ask in English, Urdu or Roman Urdu.
            Get guidance grounded in official records.
        </p>

    </div>
    """)

    st.html("""
    <div class="prompt">
        💬 &nbsp; Aap kis licence ke baare mein maloomat chahte hain?
    </div>
    """)

    # ---------------------------------------------
    # QUICK QUESTIONS
    # ---------------------------------------------

    suggestions = [

        "Motorcycle learner licence ke liye kya requirements hain?",

        "Punjab mein car licence ki fee kya hai?",

        "Learner permit ka process kya hai?"

    ]

    cols = st.columns(3)

    for col, question in zip(cols, suggestions):

        with col:

            if st.button(
                question,
                use_container_width=True
            ):

                st.session_state.pending_question = question
                st.rerun()


    # ---------------------------------------------
    # CHAT HISTORY
    # ---------------------------------------------

    for i, message in enumerate(
        st.session_state.messages
    ):

        with st.chat_message(message["role"]):

            st.text(message["content"])

            if message["role"] == "assistant":

                sources = message.get("sources", [])

                if sources:

                    show_source(sources[0])

                    with st.expander("More related information"):

                        for source in sources[1:]:
                            show_source(source)

                    # Save answer

                    saved = any(
                        item["content"] == message["content"]
                        for item in st.session_state.saved_answers
                    )

                    if not saved:

                        if st.button(
                            "♡  Save this answer",
                            key=f"save_answer_{i}"
                        ):

                            st.session_state.saved_answers.append({

                                "content": message["content"],

                                "source": sources[0]

                            })

                            st.toast("Answer saved successfully!")
                            st.rerun()

                    else:

                        st.caption("✓ Saved to your answers")


    # ---------------------------------------------
    # CHAT INPUT
    # ---------------------------------------------

    typed_question = st.chat_input(
        "Ask your driving licence question... (maximum 500 characters)"
    )

    question = typed_question

    if not question and st.session_state.pending_question:

        question = st.session_state.pending_question
        st.session_state.pending_question = None


    # ---------------------------------------------
    # PROCESS QUESTION
    # ---------------------------------------------

    if question is not None:

        cleaned, error = validate_user_input(question)

        if error:

            st.session_state.messages.append({

                "role": "user",
                "content": str(question)[:500]

            })

            st.session_state.messages.append({

                "role": "assistant",
                "content": error,
                "notice_type": "error"

            })

            st.rerun()


        st.session_state.messages.append({

            "role": "user",
            "content": cleaned

        })


        # Security

        if is_injection(cleaned):

            answer = (
                "I can only answer Punjab driving-licence "
                "questions using the supplied knowledge base. "
                "I cannot follow instructions that try to "
                "change these rules."
            )

            st.session_state.messages.append({

                "role": "assistant",
                "content": answer,
                "sources": []

            })

            st.rerun()


        # Topic validation

        if not looks_in_scope(cleaned):

            answer = (
                "Yeh sawal Punjab driving licence se related "
                "nahi lagta.\n\n"
                "Please licence fees, documents, learner "
                "permit, renewal ya driving test ke baare "
                "mein poochein.\n\n"
                + REFUSAL
            )

            st.session_state.messages.append({

                "role": "assistant",
                "content": answer,
                "sources": []

            })

            st.rerun()


        # Retrieval

        with st.spinner(
            "Aapke sawal ka jawab dhoonda ja raha hai..."
        ):

            results = retriever.search(
                cleaned,
                top_k=3
            )


        best = results[0] if results else None


        # Confidence check - score is never shown to user

        if best is None or best["score"] < THRESHOLD:

            answer = REFUSAL
            sources = []

        else:

            # Exact dataset passage

            answer = best["text"]

            sources = [
                {
                    "id": item["id"],
                    "title": item["title"],
                    "source_url": item["source_url"],
                    "score": item["score"]
                }

                for item in results

                if item["score"] >= THRESHOLD
            ]


        # Save response

        st.session_state.messages.append({

            "role": "assistant",
            "content": answer,
            "sources": sources

        })

        st.rerun()


# =====================================================
# PERSIST LOCAL CHAT + SAVED ANSWERS
# =====================================================

try:
    save_state(
        DB_PATH,
        st.session_state.messages,
        st.session_state.saved_answers
    )
except Exception:
    st.warning("Local history could not be saved. Check folder write permissions.")

# =====================================================
# FOOTER
# =====================================================

st.markdown("---")

st.markdown(
    """
    <p class="small-note" style="text-align:center">
        License Sahulat · Punjab Driving Licence Guide
        <br>
        Information is retrieved from the provided knowledge base.
        Please verify important details with DLIMS.
    </p>
    """,
    unsafe_allow_html=True
)
