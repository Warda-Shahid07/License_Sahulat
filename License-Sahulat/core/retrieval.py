"""TF-IDF retrieval. Answers are copied from KB passages, never generated."""
from __future__ import annotations

import re
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity


LICENCE_TERMS = {
    "licence", "license", "driving", "driver", "dlims", "learner", "permit",
    "motorcycle", "bike", "car", "htv", "ltv", "renewal", "renew", "duplicate",
    "fee", "fees", "fine", "fines", "test", "document", "documents", "age",
    "umar", "umr", "kaise", "kesay", "banwana", "banwa", "banwaye", "banwaon",
    "kahan", "kidhar", "kitni", "kitna", "chahiye", "zaroori", "darkar",
    "license", "licence", "challan", "traffic", "punjab", "international",
    "نیا", "لائسنس", "ڈرائیونگ", "موٹر", "سائیکل", "فیس", "عمر", "تجدید",
}


def looks_in_scope(question: str) -> bool:
    """Lightweight scope gate for Level 1; not an authorization boundary."""
    words = set(re.findall(r"[a-zA-Z0-9]+|[\u0600-\u06FF]+", question.lower()))
    return bool(words.intersection(LICENCE_TERMS))


class TfidfRetriever:
    def __init__(self, passages):
        self.passages = passages.reset_index(drop=True).copy()
        corpus = (
            self.passages["title"].fillna("").astype(str)
            + " "
            + self.passages["text"].fillna("").astype(str)
        ).tolist()

        # Word features capture terms; character features help with Roman Urdu
        # spelling variation and minor typos.
        self.word_vectorizer = TfidfVectorizer(
            lowercase=True, ngram_range=(1, 2), sublinear_tf=True,
            strip_accents="unicode", max_features=30000
        )
        self.char_vectorizer = TfidfVectorizer(
            analyzer="char_wb", ngram_range=(3, 5), lowercase=True,
            sublinear_tf=True, max_features=50000
        )
        self.word_matrix = self.word_vectorizer.fit_transform(corpus)
        self.char_matrix = self.char_vectorizer.fit_transform(corpus)

    def search(self, question: str, top_k: int = 3):
        word_query = self.word_vectorizer.transform([question])
        char_query = self.char_vectorizer.transform([question])
        word_scores = cosine_similarity(word_query, self.word_matrix).ravel()
        char_scores = cosine_similarity(char_query, self.char_matrix).ravel()

        # Simple hybrid weighting within the Level 1 TF-IDF baseline.
        scores = (0.55 * word_scores) + (0.45 * char_scores)
        ranked = scores.argsort()[::-1][:top_k]

        results = []
        for index in ranked:
            row = self.passages.iloc[int(index)].to_dict()
            row["score"] = float(scores[index])
            results.append(row)
        return results
