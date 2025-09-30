# ASTROVO – Klaar voor deploy (met online functie)

Er zit een Node.js server met WebSocket (`express` + `ws`) in dit project. Dat betekent dat **Netlify alleen** niet genoeg is voor de online functie. De *makkelijkste* en meest stabiele optie is om **alles op Render** te hosten als één webservice:

## Optie A (aanbevolen): Alles op Render (één service)

1. Push deze map (`a123/`) naar een GitHub-repo.
2. Ga naar Render → New → Web Service → Import from GitHub.
3. Kies de repo en stel in:
   - **Root directory**: `a123`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Environment**: Node
   - **Plan**: Free
4. Deploy.  
   De server serveert automatisch de `public/` map en de WebSocket connecties blijven werken, omdat frontend en backend op hetzelfde domein draaien.

> Render leest de poortwaarde uit `process.env.PORT` en dat doet deze server al goed:
> ```js
> const PORT = process.env.PORT || 5000;
> server.listen(PORT, '0.0.0.0', () => {...})
> ```

## Optie B: Frontend op Netlify + Server op Render (proxy of vaste URL)

Wil je per se Netlify gebruiken voor de frontend, dan heb je twee opties:

### B1. Client wijzen naar server-URL
Pas in `public/multiplayer.html` het WebSocket-adres aan:
```js
// Vervang dit:
const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
const wsUrl = `${protocol}//${window.location.host}`;

// Door bv. dit (na deploy op Render):
const wsUrl = "wss://jouw-render-service.onrender.com";
```
> Dan host je **public/** op Netlify (build=geen nodig; publish=`public`) en laat je WS naar Render gaan.

### B2. Netlify proxy (geavanceerd)
Je kunt met Netlify `_redirects` (of `netlify.toml`) WS-verkeer naar je Render-server proxieën.  
Let op: je huidige client gebruikt **root** (`/`) als WS-pad. Voor nette proxy’s is het beter om een pad te gebruiken, bv. `/ws`.  
Dat vraagt een kleine aanpassing in zowel client als server (WS Server mounten op `/ws` en client verbinden naar `wss://site.netlify.app/ws`), plus `_redirects` toevoegen.

## Bestanden die ik heb toegevoegd

- `render.yaml` – Render Blueprint (optioneel; maakt service-instellingen duidelijk)
- `Procfile` – Handig voor platforms die Procfile herkennen
- `netlify.toml` – Voor het geval je frontend apart wil bouwen/hosten (pas `publish` eventueel aan)

## Run lokaal

```bash
cd a123
npm install
npm start
# Open http://localhost:5000
```

Veel succes met deploy! 🎮