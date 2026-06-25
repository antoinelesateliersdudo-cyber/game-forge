import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.OPENAI_API_KEY || '';
const MODEL = process.env.OPENAI_MODEL || 'gpt-5-mini';
const ROOT = new URL('./public/', import.meta.url).pathname;

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

function send(res, status, body, type='application/json; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'self'; frame-src 'self' blob:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'"
  });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

async function readBody(req, max=40_000) {
  let data='';
  for await (const chunk of req) {
    data += chunk;
    if (data.length > max) throw new Error('Requête trop volumineuse.');
  }
  return JSON.parse(data || '{}');
}

function stripFence(value='') {
  return value.trim()
    .replace(/^```(?:html)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
}

function validateGame(html) {
  const errors=[];
  if (!/^<!doctype html>/i.test(html)) errors.push('DOCTYPE manquant');
  if (!/<html[\s>]/i.test(html) || !/<\/html>/i.test(html)) errors.push('Document HTML incomplet');
  if (!/<script[\s>]/i.test(html)) errors.push('JavaScript de jeu manquant');
  if (!/(canvas|requestAnimationFrame|addEventListener|onclick)/i.test(html)) errors.push('Aucune mécanique interactive détectée');
  if (/<script[^>]+src=/i.test(html) || /https?:\/\//i.test(html)) errors.push('Le jeu doit être autonome, sans ressource externe');
  if (html.length < 3500) errors.push('Code trop court pour un jeu abouti');
  if (html.length > 120000) errors.push('Code trop volumineux');
  return errors;
}

const SYSTEM = `Tu es un développeur senior spécialisé dans les mini-jeux HTML5 Canvas.
Tu dois produire un jeu ORIGINAL, jouable et visuellement cohérent en UN SEUL fichier HTML autonome.

Contraintes absolues :
- Réponds uniquement avec le code HTML complet, commençant par <!DOCTYPE html>.
- Aucun markdown, aucune explication, aucune ressource externe, aucun CDN, aucune image distante.
- HTML, CSS et JavaScript doivent être inclus dans le même fichier.
- Le jeu doit fonctionner au clavier ET autant que possible à la souris/tactile.
- Il doit comporter : écran d'accueil, instructions, boucle de jeu, score, victoire ou défaite, bouton rejouer, pause, difficulté progressive et interface soignée.
- Dessine les graphismes avec Canvas, CSS, formes vectorielles, particules et dégradés. Évite les simples emojis comme graphismes principaux.
- Respecte précisément les intentions de l'utilisateur : personnage, univers, objectif, ennemis, collecte, ambiance, difficulté et règles.
- Choisis librement l'architecture la plus adaptée : platformer, runner, shooter, collectathon, puzzle, défense, survie, course, labyrinthe, etc.
- Le jeu doit être réellement différent selon la demande, pas seulement recoloré ou renommé.
- Évite les popups alert(). Affiche tous les états dans le jeu.
- Le code doit être lisible, robuste, sans dépendance et prêt à être téléchargé.
- N'utilise ni eval, ni Function(), ni localStorage pour exécuter du code.
`;

async function callOpenAI(input) {
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: MODEL,
      input,
      max_output_tokens: 18000
    })
  });
  const json = await response.json();
  if (!response.ok) throw new Error(json?.error?.message || `Erreur API ${response.status}`);
  const text = json.output_text || json.output?.flatMap(o=>o.content || []).find(c=>c.type==='output_text')?.text;
  if (!text) throw new Error('L’IA n’a renvoyé aucun code exploitable.');
  return stripFence(text);
}

async function generateGame(prompt, options={}) {
  const detail = [
    `DEMANDE UTILISATEUR : ${prompt}`,
    `Niveau souhaité : ${options.difficulty || 'adapté à la demande'}`,
    `Style visuel : ${options.visualStyle || 'moderne et immersif'}`,
    `Format : ${options.mobile ? 'responsive clavier, souris et tactile' : 'ordinateur, avec support tactile si pertinent'}`,
    `Crée maintenant le jeu complet. Ne décris pas ton raisonnement.`
  ].join('\n');

  let html = await callOpenAI([
    { role: 'developer', content: SYSTEM },
    { role: 'user', content: detail }
  ]);

  let errors = validateGame(html);
  if (errors.length) {
    html = await callOpenAI([
      { role: 'developer', content: SYSTEM },
      { role: 'user', content: `Répare intégralement le jeu ci-dessous. Problèmes détectés : ${errors.join(', ')}. Conserve l'intention initiale et renvoie uniquement le fichier HTML complet.\n\n${html}` }
    ]);
    errors = validateGame(html);
  }
  if (errors.length) throw new Error(`Le code généré reste invalide : ${errors.join(', ')}`);
  return html;
}

async function serveStatic(req, res) {
  const urlPath = decodeURIComponent(new URL(req.url, `http://${req.headers.host}`).pathname);
  const requested = urlPath === '/' ? 'index.html' : urlPath.slice(1);
  const safe = normalize(requested).replace(/^(\.\.(\/|\\|$))+/, '');
  const file = join(ROOT, safe);
  if (!file.startsWith(ROOT)) return send(res, 403, {error:'Accès refusé'});
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not file');
    const content = await readFile(file);
    send(res, 200, content, mime[extname(file)] || 'application/octet-stream');
  } catch {
    send(res, 404, {error:'Fichier introuvable'});
  }
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/api/status') {
      return send(res, 200, {ready:Boolean(API_KEY), model:MODEL});
    }
    if (req.method === 'POST' && req.url === '/api/generate') {
      if (!API_KEY) return send(res, 503, {error:'La variable OPENAI_API_KEY n’est pas configurée sur le serveur.'});
      const {prompt, options} = await readBody(req);
      if (typeof prompt !== 'string' || prompt.trim().length < 12) return send(res, 400, {error:'Décris le jeu avec au moins une phrase complète.'});
      if (prompt.length > 4000) return send(res, 400, {error:'Description trop longue (4 000 caractères maximum).'});
      const html = await generateGame(prompt.trim(), options || {});
      return send(res, 200, {html});
    }
    if (req.method === 'GET') return serveStatic(req, res);
    send(res, 405, {error:'Méthode non autorisée'});
  } catch (error) {
    console.error(error);
    send(res, 500, {error:error?.message || 'Erreur interne'});
  }
});

server.listen(PORT, () => {
  console.log(`GameForge AI : http://localhost:${PORT}`);
  console.log(API_KEY ? `Modèle : ${MODEL}` : 'OPENAI_API_KEY manquante');
});
