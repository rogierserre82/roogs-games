Starfall 1.28 woestijnlaag (optie 3) - uploadpakket voor public/starfall

Vervang in de repo-map public/starfall:
- index.html
- game.js
- game-tail.js
- game-lite.js
- game-preload.js

De map in deze ZIP heet starfall/; upload de inhoud naar public/starfall/.
Fix t.o.v. 1.27 (zwarte blokken in woestijn op Samsung Galaxy S10, Chrome,
staand, tijdens dobbelen/lopen): de woestijn is geen SVG-image meer in de
statische bordlaag, maar een eigen HTML-img-laag (#desert128) onder de SVG's,
in dezelfde camera-transform dus exact synchroon. De surround-uses met enorme
bounds (-6000..7500) en heat-haze uses naar de terrain zijn verwijderd.
Spelgedrag en uiterlijk zijn ongewijzigd.
