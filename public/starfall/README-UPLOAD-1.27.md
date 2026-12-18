Starfall 1.27 woestijn-fix - uploadpakket voor public/starfall

Vervang in de repo-map public/starfall:
- index.html
- game.js
- game-tail.js
- game-lite.js
- game-preload.js

De map in deze ZIP heet starfall/; upload de inhoud naar public/starfall/.
Fix t.o.v. 1.26 (zwart beeld met ruisstrepen op Samsung Galaxy S10, Chrome, staand,
tijdens dobbelen/lopen): #map en de statische bordlaag zijn eigen composited
layers (will-change + translate3d), camera gebruikt translate3d, en de
beeld-preload decodeert niet meer tijdens het spelen en slaat grote beelden
(o.a. de woestijn) over. Spelgedrag en uiterlijk zijn ongewijzigd.
