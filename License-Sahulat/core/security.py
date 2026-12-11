"""Input checks for the License Sahulat demo."""
from html.parser import HTMLParser


MAX_INPUT_LENGTH = 500


class _TextOnlyParser(HTMLParser):
    """Remove markup and suppress script/style contents."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.suppressed = 0

    def handle_starttag(self, tag, attrs):
        if tag.lower() in {"script", "style"}:
            self.suppressed += 1

    def handle_endtag(self, tag):
        if tag.lower() in {"script", "style"} and self.suppressed:
            self.suppressed -= 1

    def handle_data(self, data):
        if not self.suppressed:
            self.parts.append(data)


def clean_user_input(raw_text: str) -> str:
    """Strip HTML tags and script/style contents; return plain text."""
    parser = _TextOnlyParser()
    parser.feed(raw_text or "")
    parser.close()
    return " ".join(" ".join(parser.parts).split())


def validate_user_input(raw_text: str) -> tuple[str | None, str | None]:
    """Return (cleaned_text, error_message)."""
    if raw_text is None or not raw_text.strip():
        return None, "Please pehle apna sawal likhein."

    cleaned = clean_user_input(raw_text)
    if not cleaned:
        return None, "Please plain text mein apna sawal likhein."

    if len(cleaned) > MAX_INPUT_LENGTH:
        return None, "Aapka sawal 500 characters se zyada hai. Please short karein."

    return cleaned, None
