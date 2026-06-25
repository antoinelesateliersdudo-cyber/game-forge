# GameForge AI

Cette version génère réellement un nouveau mini-jeu HTML/CSS/JavaScript à partir d'une description. La clé API reste sur le serveur et n'est jamais exposée dans le navigateur.

## Lancer sous Windows, macOS ou Linux

1. Installez Node.js 18 ou une version plus récente.
2. Ouvrez un terminal dans ce dossier.
3. Définissez la clé API :

### Windows PowerShell

```powershell
$env:OPENAI_API_KEY="votre-cle-api"
npm start
```

### macOS / Linux

```bash
export OPENAI_API_KEY="votre-cle-api"
npm start
```

4. Ouvrez `http://localhost:3000`.

Le modèle par défaut est `gpt-5-mini`. Pour en utiliser un autre :

```powershell
$env:OPENAI_MODEL="nom-du-modele"
```

## Mise en ligne

Déployez le dossier sur un hébergeur Node.js (Render, Railway, Fly.io, VPS, etc.), puis ajoutez `OPENAI_API_KEY` comme variable d'environnement du serveur. Ne placez jamais la clé dans `public/index.html`.

## Fonctionnement

- Le navigateur envoie la description au serveur.
- Le serveur demande à l'IA de produire un fichier HTML autonome.
- Le serveur vérifie la structure, l'interactivité et l'absence de ressources externes.
- Une deuxième génération de réparation est tentée automatiquement si le premier résultat est incomplet.
- Le jeu est affiché dans une iframe isolée et peut être téléchargé.
