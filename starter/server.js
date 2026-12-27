// Profile Cards: turns a form into a shareable profile card.
// Start it with "npm run dev" or "npm start", then open http://localhost:3000

const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const { createStore } = require('./store');

const app = express();
const PORT = process.env.PORT || 3000;
const profiles = createStore(path.join(__dirname, 'data', 'profiles.json'), []);

const LIMITS = { name: 60, bio: 280, skills: 8, skill: 24 };
const COLORS = ['#4f46e5', '#0f766e', '#b45309', '#be185d', '#1d4ed8', '#6d28d9', '#047857', '#9f1239'];
const LINK_LABELS = { github: 'GitHub', linkedin: 'LinkedIn', website: 'Website' };

app.use(express.json({ limit: '20kb' }));
app.use(express.static(path.join(__dirname, 'public')));

function cleanText(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}

function initialsOf(name) {
  const words = name.split(' ').filter(Boolean);
  const first = [...words[0]][0] || '';
  const last = words.length > 1 ? [...words[words.length - 1]][0] : '';
  return (first + last).toUpperCase();
}

function slugify(name) {
  const base = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'profile';
  return `${base}-${crypto.randomBytes(2).toString('hex')}`;
}

function colorFor(name) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return COLORS[hash % COLORS.length];
}

function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, (ch) => entities[ch]);
}

function webAddress(value, hosts) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (hosts && !hosts.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`))) return null;
    return url.href;
  } catch {
    return null;
  }
}

function normalizeSkills(value) {
  const items = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : [];

  const seen = new Set();
  const result = [];

  for (const item of items) {
    const cleaned = cleanText(item);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }

  return result;
}

function readProfile(body = {}) {
  const errors = {};

  const name = cleanText(body.name);
  if (name.length < 2) errors.name = 'Enter a name of at least 2 characters.';
  else if (name.length > LIMITS.name) errors.name = `Keep the name to ${LIMITS.name} characters or fewer.`;

  const bio = cleanText(body.bio ?? '');
  if (bio.length > LIMITS.bio) errors.bio = `Keep the bio to ${LIMITS.bio} characters or fewer.`;

  const skills = normalizeSkills(body.skills);
  if (skills.length > LIMITS.skills) {
    errors.skills = `Enter at most ${LIMITS.skills} skills.`;
  } else if (skills.some((s) => s.length > LIMITS.skill)) {
    errors.skills = `Each skill must be ${LIMITS.skill} characters or fewer.`;
  }

  const rawLinks = body.links && typeof body.links === 'object' ? body.links : {};
  const links = {};

  const githubRaw = cleanText(rawLinks.github ?? '');
  if (githubRaw) {
    const url = webAddress(githubRaw, ['github.com']);
    if (!url) errors.github = 'Enter a valid GitHub URL.';
    else links.github = url;
  }

  const linkedinRaw = cleanText(rawLinks.linkedin ?? '');
  if (linkedinRaw) {
    const url = webAddress(linkedinRaw, ['linkedin.com']);
    if (!url) errors.linkedin = 'Enter a valid LinkedIn URL.';
    else links.linkedin = url;
  }

  const websiteRaw = cleanText(rawLinks.website ?? '');
  if (websiteRaw) {
    const url = webAddress(websiteRaw);
    if (!url) errors.website = 'Enter a valid http or https URL.';
    else links.website = url;
  }

  if (Object.keys(errors).length > 0) return { errors };
  return { profile: { name, bio, skills, links } };
}

function pageShell(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="/style.css">
</head>
<body class="card-page">
  <main>
    ${body}
    <p class="back"><a href="/">Make your own card</a></p>
  </main>
</body>
</html>`;
}

function renderCardPage(p) {
  const bioHtml = p.bio ? `<p class="card-bio">${escapeHtml(p.bio)}</p>` : '';

  const skillsHtml = p.skills && p.skills.length
    ? `<ul class="chips">${p.skills.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul>`
    : '';

  const linkEntries = Object.entries(p.links || {})
    .filter(([, href]) => Boolean(href))
    .map(([key, href]) => {
      const label = LINK_LABELS[key] || key;
      return `<a class="card-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
    });

  const linksHtml = linkEntries.length
    ? `<div class="card-links">${linkEntries.join('')}</div>`
    : '';

  const cardHtml = `
    <article class="card" style="--card-color: ${escapeHtml(p.color)}">
      <div class="card-band"></div>
      <div class="avatar" aria-hidden="true">${escapeHtml(p.initials)}</div>
      <h1 class="card-name">${escapeHtml(p.name)}</h1>
      ${bioHtml}
      ${skillsHtml}
      ${linksHtml}
    </article>`;

  return pageShell(`${p.name}: profile card`, cardHtml);
}

app.get('/api/profiles', (req, res) => {
  const list = profiles.all()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 12)
    .map((p) => ({ ...p, url: `/p/${p.slug}` }));
  res.json(list);
});

app.post('/api/profiles', (req, res) => {
  const { errors, profile } = readProfile(req.body);
  if (errors) {
    return res.status(400).json({ error: 'Please fix the marked fields.', fields: errors });
  }

  const slug = slugify(profile.name);
  const record = {
    id: crypto.randomUUID(),
    slug,
    initials: initialsOf(profile.name),
    color: colorFor(profile.name),
    createdAt: new Date().toISOString(),
    ...profile,
  };

  const current = profiles.all();
  current.push(record);
  profiles.save(current);

  res.status(201).json({ ...record, url: `/p/${slug}` });
});

app.get('/p/:slug', (req, res) => {
  const profile = profiles.all().find((p) => p.slug === req.params.slug);
  if (!profile) {
    return res.status(404).send(pageShell('Card not found', '<h1>Card not found</h1><p>There is no card at this address.</p>'));
  }
  res.send(renderCardPage(profile));
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'There is no API route at this address.' });
});

app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server.' : err.message });
});

app.listen(PORT, () => {
  console.log(`Profile Cards is running at http://localhost:${PORT}`);
});
