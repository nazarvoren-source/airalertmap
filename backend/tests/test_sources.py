import unittest

from sources import parse_html_lines, parse_json_items, parse_telegram

SAMPLE = (
    '<div class="tgme_widget_message_wrap"><div class="tgme_widget_message" data-post="BelgorodDRONE/42">'
    '<time datetime="2026-01-01T12:00:00+00:00"></time>'
    '<div class="tgme_widget_message_text js-message_text">БПЛА над Белгородом</div></div></div>'
)


class SourceTests(unittest.TestCase):
    def test_telegram_parsing(self):
        messages = parse_telegram(SAMPLE)
        self.assertEqual(messages[0]["message_id"], "42")
        self.assertEqual(messages[0]["url"], "https://t.me/BelgorodDRONE/42")
        self.assertTrue(messages[0]["published_at"].endswith("Z"))

    def test_html_keyword_filter(self):
        self.assertEqual(len(parse_html_lines("<p>Погода хорошая. Сообщения о БПЛА над Курской областью.</p>")), 1)

    def test_json_items(self):
        self.assertEqual(parse_json_items({"items": [{"text": "Тревога", "id": "x"}]})[0]["message_id"], "x")


if __name__ == "__main__":
    unittest.main()
