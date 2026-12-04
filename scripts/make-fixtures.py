"""
Erzeugt die Golden-File-Beispiele für den Import (tests/fixtures): ein PDF mit Kopf- und
Fußzeilen, Seitenzahlen und Silbentrennung sowie ein EPUB mit Spine-Reihenfolge, Fußnoten
und Inhaltsverzeichnis. Die erwarteten Absätze stehen in *.expected.txt.

    python3 scripts/make-fixtures.py      (braucht reportlab: pip install reportlab)
"""
import pathlib
import zipfile

from reportlab.lib.pagesizes import A5
from reportlab.pdfgen import canvas

OUT = pathlib.Path(__file__).resolve().parent.parent / "tests" / "fixtures"
OUT.mkdir(parents=True, exist_ok=True)

# Je Seite: Absätze als Liste von Zeilen, wie sie im Satz umbrochen sind.
PAGES = [
    [
        ["Erstes Kapitel"],
        [
            "Flinn wohnte in einem gemütlichen Fuchs-",
            "bau am Rand des Waldes. Jeden Morgen",
            "lief er zum Bach und trank.",
        ],
        ["Eines Tages hörte er ein leises Rascheln", "hinter der großen Eiche."],
    ],
    [
        [
            "„Wer ist da?“, rief Flinn. Niemand",
            "antwortete. Er schlich näher und sah",
            "eine kleine Maus, die zitterte.",
        ],
        ["Zweites Kapitel"],
        ["Die Maus hieß Mira und hatte sich ver-", "laufen. Flinn brachte sie nach Hause."],
    ],
    [
        [
            "Seitdem besuchten sich die beiden jeden",
            "Sonntag und spielten Verstecken im Moos.",
        ],
    ],
]


def make_pdf() -> None:
    path = OUT / "flinn.pdf"
    c = canvas.Canvas(str(path), pagesize=A5)
    c.setTitle("Flinn und Mira")
    width, height = A5
    for number, paragraphs in enumerate(PAGES, start=1):
        c.setFont("Helvetica-Oblique", 8)
        c.drawString(40, height - 30, "Flinn und Mira - Eine Waldgeschichte")
        c.drawCentredString(width / 2, 25, f"- {number} -")
        y = height - 70
        for paragraph in paragraphs:
            heading = paragraph[0].endswith("Kapitel")
            c.setFont("Helvetica-Bold" if heading else "Helvetica", 14 if heading else 10.5)
            for line in paragraph:
                c.drawString(40, y, line)
                y -= 20 if heading else 14
            y -= 12
        c.showPage()
    c.save()


EPUB_FILES = {
    "mimetype": "application/epub+zip",
    "META-INF/container.xml": """<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>""",
    "OEBPS/content.opf": """<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="id">urn:uuid:7d1c2a1e-0000-4000-8000-000000000001</dc:identifier>
    <dc:title>Okti &amp; das Riff</dc:title>
    <dc:language>de</dc:language>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="c2" href="Text/kapitel%202.xhtml" media-type="application/xhtml+xml"/>
    <item id="c1" href="Text/kapitel1.xhtml" media-type="application/xhtml+xml"/>
    <item id="notes" href="Text/notes.xhtml" media-type="application/xhtml+xml"/>
    <item id="css" href="style.css" media-type="text/css"/>
  </manifest>
  <spine>
    <itemref idref="nav" linear="no"/>
    <itemref idref="c1"/>
    <itemref idref="c2"/>
    <itemref idref="notes" linear="no"/>
  </spine>
</package>""",
    "OEBPS/nav.xhtml": """<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Inhalt</title></head>
<body><nav epub:type="toc"><ol><li><a href="Text/kapitel1.xhtml">Kapitel 1</a></li></ol></nav></body>
</html>""",
    "OEBPS/Text/kapitel1.xhtml": """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Kapitel 1</title><style>p { margin: 0 }</style></head>
<body>
  <h1>Kapitel 1: Im Riff</h1>
  <p>Okti, die kleine Krake, wohnte zwischen <em>bunten</em> Korallen.<a epub:type="noteref" href="notes.xhtml#n1">1</a>
  Sie hatte acht Arme &amp; jeden Tag viel zu tun.</p>
  <p>Am liebsten spielte sie mit den Fischen&#160;&#8211; aber nur, wenn die Sonne schien.</p>
  <aside epub:type="footnote" id="n1"><p>Korallen sind Tiere, keine Pflanzen.</p></aside>
  <p>&#x201E;Kommt mit!&#x201C;, rief sie.<br/>Und alle schwammen los.</p>
</body>
</html>""",
    "OEBPS/Text/kapitel 2.xhtml": """<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>Kapitel 2</title></head>
<body>
  <h2>Kapitel 2: Der Sturm</h2>
  <div class="text">
    <p>Eines Abends zog ein Sturm auf. Die Wellen wurden hoch und grau.</p>
    <p>Okti versteckte sich in einer Höhle und wartete, bis es ruhig war.</p>
  </div>
</body>
</html>""",
    "OEBPS/Text/notes.xhtml": """<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Anmerkungen</title></head>
<body><p>Diese Anmerkungen gehören nicht zum Lesetext.</p></body></html>""",
    "OEBPS/style.css": "body { font-family: serif; }",
}


def make_epub() -> None:
    path = OUT / "okti.epub"
    with zipfile.ZipFile(path, "w") as z:
        z.writestr(zipfile.ZipInfo("mimetype"), EPUB_FILES["mimetype"], zipfile.ZIP_STORED)
        for name, content in EPUB_FILES.items():
            if name != "mimetype":
                z.writestr(name, content, zipfile.ZIP_DEFLATED)


if __name__ == "__main__":
    make_pdf()
    make_epub()
    print("Fixtures geschrieben nach", OUT)
