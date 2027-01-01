# Wildgrund

Survival-Spiel in einer natürlichen 3D-Landschaft: keine Monster, sondern wilde Tiere.

**Spielen:** `index.html` im Browser öffnen (Chrome, Edge, Firefox, Safari). Kein Server, kein Internet nötig.

## Steuerung
| Taste | Aktion |
|---|---|
| WASD / Shift / C | Laufen / Sprinten / Schleichen |
| Leertaste | Springen, Schwimmen |
| Linksklick (halten) | Sammeln, Fällen, Angreifen |
| Rechtsklick | Aufstellen, Essen, Trinken |
| 1–9 / Mausrad | Gegenstand wählen |
| E | Rucksack & Herstellen |
| M / H | Ton / Hilfe |

Am Handy: links wischen zum Laufen, rechts zum Umsehen, dazu Knöpfe.

## Tipps
- Lose Steine und Äste liegen herum; ins Gras schlagen gibt Pflanzenfasern.
- Steine + Stöcke → Axt (schneller fällen) und Spitzhacke (Kohle- und Eisenfelsen).
- Feuer wärmt, brät Fleisch, hält Wölfe und Bären fern und setzt den Wiedereinstiegspunkt.
- Palisaden sichern das Lager, im Fellzelt frierst du nicht.
- Schleichen, damit Wild nicht so früh flieht.

## Entwickeln
Quellcode in `src/`, danach `npm install && npm run build` (erzeugt `index.html`). Nutzt [three.js](https://threejs.org) (MIT-Lizenz).
