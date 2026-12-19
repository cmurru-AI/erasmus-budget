# Erasmus Budget

App installabile (PWA) per monitorare il budget delle mobilità Erasmus+ e archiviare gli scontrini.
Tutti i dati restano sul dispositivo.

## Funzioni (v0.1)
- Mobilità con budget per voce (viaggio, supporto individuale, organizzativo, inclusione, costi eccezionali, tasse corsi)
- Spese da foto dello scontrino (lettura sul dispositivo con Tesseract.js) o inserite a mano
- Schermata di conferma: i dati letti vanno sempre controllati
- Valute estere con tasso BCE del giorno (o inserito a mano)
- Avviso doppioni, controllo date fuori periodo, "chi ha pagato"
- Report stampabile/PDF con allegati numerati, esportazione CSV per Excel
- Backup e ripristino completo (dati + foto) in un file JSON

## Sviluppo
    npm install
    npm run dev      # sviluppo
    npm run build    # versione da pubblicare (cartella dist)
