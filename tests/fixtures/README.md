# Golden Files für den Import

| Datei       | Prüft                                                                                            |
| ----------- | ------------------------------------------------------------------------------------------------ |
| `flinn.pdf` | Zeilen aus y-Koordinaten, Kopfzeile und Seitenzahlen weg, Silbentrennung, Absätze über Seiten    |
| `okti.epub` | Spine-Reihenfolge, Pfade mit Leerzeichen, Inhaltsverzeichnis und Fußnoten weg, Zeichenreferenzen |

`*.expected.txt` enthält die erwarteten Absätze nach der Normalisierung, einer je Zeile.
Neu erzeugen mit `python3 scripts/make-fixtures.py` (braucht reportlab).
