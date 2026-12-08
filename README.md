# Kalorien-Tracker

Persönlicher Kalorien-Tracker als Web-App (PWA): Barcode scannen, Lebensmittel suchen, Gramm eingeben, Tagesprotokoll mit kcal und Makros.

- Produktdaten: [Open Food Facts](https://world.openfoodfacts.org) (ODbL), [USDA FoodData Central](https://fdc.nal.usda.gov)
- Barcode-Erkennung: nativer BarcodeDetector, sonst [ZXing](https://github.com/zxing-js/browser)
- Daten bleiben im Browser (localStorage), Export/Import als JSON

Statische Seite ohne Build. Lokal testen: `npx serve .`
