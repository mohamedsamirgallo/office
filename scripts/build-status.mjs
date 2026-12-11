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
  working: 'working', busy: 'working', 'شغال': 'working',
  idle: 'idle', free: 'idle', 'فاضي': 'idle',
  waiting: 'waiting', 'مستني رد': 'waiting', 'مستني': 'waiting',
};

function norm(v) {
  const s = String(v || '').trim();
  return STATUS[s] || STATUS[s.toLowerCase()] || 'idle';
}

const nowMs = Date.now();
const now = new Date(nowMs).toISOString();
const today = now.slice(0, 10);

const HEADER = [
  '# حالة المكتب — الملف ده هو المصدر اللي بنعدّله بإيدينا.',
  '# تعديل سريع: من الموبايل افتح الملف ده، غيّر الحالة أو المهمة أو الدقايق، واحفظ.',
  '# كل مرة تحفظ فيه، الـ Action بيولّد status.json ويدفعه للريبو لوحده.',
  '#',
  '# شكل السطر:  id | الاسم | الدور | الحالة | الدقايق | المهمة',
  '# الحالة: working = شغال · idle = فاضي · waiting = مستني رد',
  '# الدقايق = الوقت المتبقي بالدقايق من لحظة الحفظ (0 = مفيش عدّاد)',
  '# سطر بيبدأ بـ + = حاجة خلصت، وبيتسجل تحت القسم اللي قبله:  + العنوان | التاريخ',
  '',
];

function toEta(status, minutes) {
  if (status !== 'working' || !(minutes > 0)) return null;
  return new Date(nowMs + minutes * 60000).toISOString();
}

/* ---------- status.txt ⇒ status.json ---------- */
async function toJson() {
  const text = await readFile(SRC, 'utf8');
  const meta = {};
  const employees = [];

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;

    const lower = line.toLowerCase();
    if (lower.startsWith('company:')) { meta.company = line.slice(8).trim(); continue; }
    if (lower.startsWith('tagline:')) { meta.tagline = line.slice(8).trim(); continue; }

    if (line.startsWith('+')) {
      if (!employees.length) continue;
      const [title, at] = line.slice(1).split('|').map((s) => s.trim());
      if (!title) continue;
      employees[employees.length - 1].done.push({ title, at: at || today });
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
    let minutes = 0;
    let task = '';
    if (parts.length >= 6) {
      minutes = parseInt(parts[4], 10) || 0;
      task = parts.slice(5).join(' | ');
    } else {
      task = parts.slice(4).join(' | ');
    }
    if (!id || !name) continue;

    employees.push({
      id,
      name,
      role,
      status,
      minutes: minutes > 0 ? minutes : 0,
      eta: toEta(status, minutes),
      task: task.trim() || 'مفيش مهمة مسجّلة',
      updated_at: now,
      done: [],
    });
  }

  if (!employees.length) {
    console.error('status.txt مفيهوش ولا قسم — مافيش تغيير في status.json.');
    process.exit(1);
  }

  const out = {
    company: meta.company || 'مكتب محمد سمير',
    tagline: meta.tagline || 'حالة الفريق دلوقتي',
    updated_at: now,
    employees,
  };

  await writeFile(OUT, JSON.stringify(out, null, 2) + '\n', 'utf8');

  const working = employees.filter((e) => e.status === 'working').length;
  const waiting = employees.filter((e) => e.status === 'waiting').length;
  console.log(
    'status.json اتكتب: ' + employees.length + ' قسم · شغال ' + working +
    ' · مستني رد ' + waiting + ' · فاضي ' + (employees.length - working - waiting) +
    ' · بعدّاد ' + employees.filter((e) => e.eta).length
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
    let minutes = Number.isFinite(e.minutes) ? e.minutes : 0;
    if (!minutes && e.eta) {
      const left = Math.round((new Date(e.eta).getTime() - nowMs) / 60000);
      minutes = left > 0 ? left : 0;
    }
    lines.push(
      [e.id, e.name, e.role || '', norm(e.status), minutes, e.task || 'مفيش مهمة مسجّلة'].join(' | ')
    );
    for (const d of e.done || []) {
      const title = typeof d === 'string' ? d : d.title || '';
      const at = typeof d === 'string' ? today : d.at || today;
      if (title) lines.push('+ ' + title + ' | ' + at);
    }
    lines.push('');
  }

  await writeFile(SRC, lines.join('\n'), 'utf8');
  console.log('status.txt اتكتب من status.json — ' + (data.employees || []).length + ' قسم');
}

if (process.argv.includes('--from-json')) await toText();
else await toJson();
