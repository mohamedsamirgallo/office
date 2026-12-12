#!/usr/bin/env node
// scripts/build-status.mjs
// بيحوّل بين status.txt (الملف اللي بنعدّله بإيدينا) و status.json (اللي الصفحة بتقراه).
// مفيش أي مكتبات خارجية — Node بس.
//
//   node scripts/build-status.mjs            → status.txt  ⇒  status.json
//   node scripts/build-status.mjs --from-json → status.json ⇒  status.txt

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'status.txt');
const OUT = path.join(root, 'status.json');

const STATUS = {
  working: 'working', busy: 'working', 'مشغول': 'working', 'شغال': 'working',
  idle: 'idle', free: 'idle', 'فاضي': 'idle',
  waiting: 'waiting', 'مستني': 'waiting', 'مستني رد': 'waiting',
};

function norm(v) {
  const s = String(v || '').trim();
  return STATUS[s] || STATUS[s.toLowerCase()] || 'idle';
}

const nowMs = Date.now();
const now = new Date(nowMs).toISOString();
const today = now.slice(0, 10);
const EMPTY = '—';

const HEADER = [
  '# حالة المكتب — الملف ده هو المصدر اللي بنعدّله بإيدينا.',
  '# من الموبايل: افتح الملف، عدّل سطر الشخص، احفظ. الصفحة بتتحدث لوحدها في أقل من دقيقة.',
  '#',
  '# شكل السطر:  id | الاسم | الدور | الحالة | وصل لفين | مستني إيه | شغال على إيه',
  '# الحالة: working = مشغول · idle = فاضي · waiting = مستني',
  '# «وصل لفين» و«مستني إيه»: نص حر. سيبها — لو مش عارفها.',
  '# سطر بيبدأ بـ + = حاجة خلصها، وبيتسجل تحت الشخص اللي قبله:  + العنوان | التاريخ',
  '',
];

/* ---------- status.txt ⇒ status.json ---------- */
async function toJson() {
  const text = await readFile(SRC, 'utf8');
  const meta = {};
  const people = [];

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;

    const lower = line.toLowerCase();
    if (lower.startsWith('company:')) { meta.company = line.slice(8).trim(); continue; }
    if (lower.startsWith('tagline:')) { meta.tagline = line.slice(8).trim(); continue; }

    if (line.startsWith('+')) {
      if (!people.length) continue;
      const [title, at] = line.slice(1).split('|').map((s) => s.trim());
      if (!title) continue;
      people[people.length - 1].done.push({ title, at: at || today });
      continue;
    }

    const parts = line.split('|').map((s) => s.trim());
    if (parts.length < 5) {
      console.warn('سطر مش مفهوم ومتجاهل: ' + line);
      continue;
    }

    const id = parts[0];
    const name = parts[1];
    const role = parts[2];
    const status = norm(parts[3]);
    let progress = '';
    let waiting = '';
    let task = '';

    if (parts.length >= 7) {
      progress = parts[4];
      waiting = parts[5];
      task = parts.slice(6).join(' | ');
    } else if (parts.length === 6 && /^\d+$/.test(parts[4])) {
      // الصيغة القديمة اللي كان فيها عمود الدقايق
      task = parts.slice(5).join(' | ');
    } else {
      task = parts.slice(4).join(' | ');
    }
    if (!id || !name) continue;

    people.push({
      id,
      name,
      role,
      status,
      progress: progress && progress !== EMPTY ? progress : '',
      waiting: waiting && waiting !== EMPTY ? waiting : '',
      task: task.trim() || 'مفيش مهمة مسجّلة',
      updated_at: now,
      done: [],
    });
  }

  if (!people.length) {
    console.error('status.txt مفيهوش ولا شخص — مافيش تغيير في status.json.');
    process.exit(1);
  }

  const out = {
    company: meta.company || 'مكتب محمد سمير',
    tagline: meta.tagline || 'مين فاضي ومين مشغول',
    updated_at: now,
    employees: people,
  };

  await writeFile(OUT, JSON.stringify(out, null, 2) + '\n', 'utf8');

  const n = (s) => people.filter((p) => p.status === s).length;
  console.log(
    'status.json اتكتب: ' + people.length + ' شخص · مشغول ' + n('working') +
    ' · فاضي ' + n('idle') + ' · مستني ' + n('waiting')
  );
}

/* ---------- status.json ⇒ status.txt (لما حد يعدّل من admin.html) ---------- */
async function toText() {
  const data = JSON.parse(await readFile(OUT, 'utf8'));
  const lines = HEADER.slice();
  if (data.company) lines.push('company: ' + data.company);
  if (data.tagline) lines.push('tagline: ' + data.tagline);
  lines.push('');

  for (const e of data.employees || []) {
    lines.push(
      [
        e.id,
        e.name,
        e.role || '',
        norm(e.status),
        e.progress || EMPTY,
        e.waiting || EMPTY,
        e.task || 'مفيش مهمة مسجّلة',
      ].join(' | ')
    );
    for (const d of e.done || []) {
      const title = typeof d === 'string' ? d : d.title || '';
      const at = typeof d === 'string' ? today : d.at || today;
      if (title) lines.push('+ ' + title + ' | ' + at);
    }
    lines.push('');
  }

  await writeFile(SRC, lines.join('\n'), 'utf8');
  console.log('status.txt اتكتب من status.json — ' + (data.employees || []).length + ' شخص');
}

if (process.argv.includes('--from-json')) await toText();
else await toJson();
