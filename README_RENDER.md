# Deploy op Render (één service, met WebSocket)

Dit project is klaar voor Render. Het bevat:
- `server.js` (Express + WebSocket)
- `public/` (frontend)
- `package.json` met `start` script en Node engine
- `render.yaml` (optioneel; je kunt ook via de UI configureren)
- `Procfile` (optioneel)

## Stappen (UI)
1. Zet de map `a123/` in een GitHub-repository.
2. Ga naar https://render.com → **New** → **Web Service** → **Build and deploy from a Git repository**.
3. Kies je repo.
4. **Root Directory**: `a123`
5. **Environment**: Node
6. **Build Command**: `npm install`
7. **Start Command**: `npm start`
8. **Instance Type/Plan**: Free (kan slapen na inactiviteit)
9. Deploy.

De server gebruikt `process.env.PORT` en bindt op `0.0.0.0`, wat vereist is bij Render.

## Lokaal runnen
```bash
cd a123
npm install
npm start
# open http://localhost:5000
```

## Tips
- Als je later tóch een aparte frontend wilt hosten (Netlify/Vercel), zorg dan dat de client-WebSocket-URL naar je Render-domein wijst.