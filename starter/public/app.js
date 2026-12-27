if (window.location.search) {
  window.history.replaceState({}, '', '/');
}

const FIELDS = ['name', 'bio', 'skills', 'github', 'linkedin', 'website'];
const LINK_LABELS = { github: 'GitHub', linkedin: 'LinkedIn', website: 'Website' };

const $ = (id) => document.getElementById(id);

const form = $('card-form');
const makeButton = $('make');
const formError = $('form-error');
const result = $('result');
const resultLink = $('result-link');
const copyButton = $('copy');
const recentList = $('recent');
const recentEmpty = $('recent-empty');

function cleanText(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}

function initialsOf(name) {
  const words = cleanText(name).split(' ').filter(Boolean);
  if (!words.length) return '?';
  const first = [...words[0]][0] || '';
  const last = words.length > 1 ? [...words[words.length - 1]][0] : '';
  return (first + last).toUpperCase() || '?';
}

function splitSkills(value) {
  return String(value || '')
    .split(',')
    .map((s) => cleanText(s))
    .filter(Boolean);
}

function clearErrors() {
  for (const key of FIELDS) {
    const el = $(key);
    const errEl = $(`err-${key}`);
    if (el) el.removeAttribute('aria-invalid');
    if (errEl) errEl.textContent = '';
  }
  if (formError) {
    formError.textContent = '';
    formError.hidden = true;
  }
}

function showErrors(fields, message) {
  for (const [key, text] of Object.entries(fields || {})) {
    if (!FIELDS.includes(key)) continue;
    const el = $(key);
    const errEl = $(`err-${key}`);
    if (el) el.setAttribute('aria-invalid', 'true');
    if (errEl) errEl.textContent = text;
  }
  if (formError) {
    formError.textContent = message || '';
    formError.hidden = !message;
  }
  const first = FIELDS.find((key) => fields && fields[key] && $(key));
  if (first) $(first).focus();
}

function updatePreview() {
  const rawName = cleanText($('name')?.value || '');
  const name = rawName || 'Your name';
  const bio = cleanText($('bio')?.value || '');
  const skills = splitSkills($('skills')?.value || '');

  const pvAvatar = $('pv-avatar');
  const pvName = $('pv-name');
  const pvBio = $('pv-bio');
  const pvSkills = $('pv-skills');
  const pvLinks = $('pv-links');

  if (pvName) pvName.textContent = name;
  if (pvAvatar) pvAvatar.textContent = rawName ? initialsOf(rawName) : '?';
  if (pvBio) pvBio.textContent = bio || 'A line or two about you.';

  if (pvSkills) {
    pvSkills.replaceChildren(
      ...skills.slice(0, 8).map((skill) => {
        const li = document.createElement('li');
        li.textContent = skill;
        return li;
      })
    );
  }

  if (pvLinks) {
    const entries = [
      ['github', cleanText($('github')?.value || '')],
      ['linkedin', cleanText($('linkedin')?.value || '')],
      ['website', cleanText($('website')?.value || '')],
    ].filter(([, href]) => Boolean(href));

    pvLinks.replaceChildren(
      ...entries.map(([key, href]) => {
        const a = document.createElement('a');
        a.className = 'card-link';
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = LINK_LABELS[key] || key;
        return a;
      })
    );
  }
}

async function loadRecent() {
  if (!recentList) return;
  try {
    const res = await fetch('/api/profiles');
    if (!res.ok) throw new Error(String(res.status));
    const list = await res.json();

    recentList.replaceChildren(
      ...list.map((p) => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = p.url || `/p/${p.slug}`;
        a.textContent = p.name;
        li.appendChild(a);
        return li;
      })
    );

    if (recentEmpty) recentEmpty.hidden = list.length > 0;
  } catch {
    // Keep existing list if refresh fails
  }
}

if (copyButton && resultLink) {
  copyButton.addEventListener('click', async () => {
    const fullUrl = new URL(resultLink.getAttribute('href') || '/', window.location.origin).href;
    try {
      await navigator.clipboard.writeText(fullUrl);
      copyButton.textContent = 'Copied';
      setTimeout(() => { copyButton.textContent = 'Copy link'; }, 1500);
    } catch {
      // Ignore clipboard failure
    }
  });
}

form.addEventListener('input', updatePreview);

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearErrors();
  if (result) result.hidden = true;

  const payload = {
    name: $('name').value,
    bio: $('bio').value,
    skills: $('skills').value,
    links: {
      github: $('github').value,
      linkedin: $('linkedin').value,
      website: $('website').value,
    },
  };

  makeButton.disabled = true;

  try {
    const res = await fetch('/api/profiles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));

    if (res.status === 400) {
      showErrors(data.fields, data.error || 'Please fix the marked fields.');
      return;
    }

    if (res.status === 201) {
      if (resultLink) resultLink.href = data.url;
      if (result) result.hidden = false;
      await loadRecent();
      return;
    }

    showErrors({}, data.error || 'Could not create the card.');
  } catch {
    showErrors({}, 'Could not reach the server. Please try again.');
  } finally {
    makeButton.disabled = false;
  }
});

updatePreview();
loadRecent();
