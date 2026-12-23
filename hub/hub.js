// The home screen: the course list, and per course its games and what the player already knows
// (kit/progress.js, written by the games). Data: dist/packs/courses.json and <course>.hub.json.
import { h } from '../kit/dom.js';
import { registerOffline } from '../kit/offline.js';
import { loadPack } from '../kit/packs.js';
import { progressOf, standing } from '../kit/progress.js';
import { aiNote, feedbackLink } from '../kit/share.js';
import { dayMonth } from '../kit/text.js';

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const PACKS = '../dist/packs/';
const hub = { courses: null, course: null };
window.hub = hub; // for tests

const plural = (n, one, many) => (n === 1 ? one : `${n} ${many}`);

function courseList(courses) {
  app.replaceChildren(h('div', { class: 'screen' },
    h('div', { class: 'bar hud' }, h('h1', { class: 'title' }, 'משחקי השיעורים')),
    h('div', { class: 'scroll' },
      h('p', {}, 'משחקים שנבנו מהשיעורים של כל קורס. בוחרים קורס:'),
      courses.map((c) => h('a', { class: 'course-card', 'data-check': 'course', href: `?course=${encodeURIComponent(c.slug)}` },
        h('span', { class: 'name' }, c.name), h('span', { class: 'n' }, plural(c.games.length, 'משחק אחד', 'משחקים')))),
      aiNote())));
}

function coursePage(data) {
  const p = progressOf(data.course.slug);
  const ids = Object.keys(data.concepts);
  const count = (kind) => ids.filter((id) => standing(p.concepts[id]) === kind).length;
  const known = count('known');
  const met = ids.length - count('new');
  // Lessons, with the share of their concepts the player already knows.
  const lessons = data.lessons.map((l) => {
    const mine = ids.filter((id) => data.concepts[id].lesson === l.id);
    const k = mine.filter((id) => standing(p.concepts[id]) === 'known').length;
    return { ...l, total: mine.length, known: k };
  }).filter((l) => l.total);
  const shaky = ids.filter((id) => standing(p.concepts[id]) === 'shaky')
    .sort((a, b) => p.concepts[b].wrong - p.concepts[a].wrong).slice(0, 8);

  const games = data.games.map((g) => {
    const r = p.games[g.id];
    const line = !r ? 'עוד לא שיחקת' : `${plural(r.played, 'שיחקת פעם אחת', 'פעמים שיחקת')} · ${plural(r.won, 'ניצחון אחד', 'ניצחונות')}`;
    return h('a', { class: 'game-card', 'data-check': 'game', href: `../skeletons/${g.id}/?course=${encodeURIComponent(data.course.slug)}` },
      h('span', { class: 'name' }, g.name),
      h('span', { class: 'blurb' }, g.blurb),
      h('span', { class: 'meta' }, `כ-${g.minutes} דקות · ${line}`),
      r?.best ? h('span', { class: 'meta best' }, `השיא: ${r.best.summary}`) : null);
  });

  app.replaceChildren(h('div', { class: 'screen' },
    h('div', { class: 'bar hud' },
      hub.courses?.length > 1 ? h('a', { class: 'btn', 'data-check': 'back', 'aria-label': 'כל הקורסים', href: './' }, '→') : null,
      h('h1', { class: 'title' }, 'משחקי השיעורים')),
    h('div', { class: 'scroll' },
      h('p', { class: 'big' }, data.course.name),
      aiNote(),
      games,
      h('section', { class: 'mastery', 'data-check': 'mastery' },
        h('h2', {}, 'מה כבר יודעים'),
        h('p', {}, met ? `שולטים ב-${known} מתוך ${ids.length} מושגים · פגשת ${met}` : `${ids.length} מושגים בקורס. עוד לא שיחקת, אז אין כאן עדיין התקדמות.`),
        lessons.map((l) => h('div', { class: 'lesson-row' },
          h('span', { class: 'lesson' }, l.title, l.date ? h('span', { class: 'n' }, dayMonth(l.date)) : null),
          h('span', { class: 'bar-track', 'aria-label': `${l.known} מתוך ${l.total}` }, h('i', { style: `inline-size: ${Math.round((100 * l.known) / l.total)}%` })),
          h('span', { class: 'n' }, `${l.known}/${l.total}`))),
        shaky.length ? h('p', { class: 'shaky' }, 'כדאי לחזור על: ', shaky.map((id) => data.concepts[id].label).join(' · ')) : null),
      h('p', { class: 'muted tip' }, 'באייפון: כפתור השיתוף ואז "הוספה למסך הבית", כדי לפתוח את המשחקים כמו אפליקציה. אחרי פתיחה אחת הם עובדים גם בלי אינטרנט.'),
      h('div', { class: 'share-row' }, feedbackLink(data.course.name)))));
}

try {
  hub.courses = (await loadPack('courses', PACKS))?.courses ?? [];
  const slug = params.get('course') ?? (hub.courses.length === 1 ? hub.courses[0].slug : null);
  if (!slug) courseList(hub.courses);
  else {
    hub.course = await loadPack(`${slug}.hub`, PACKS);
    if (!hub.course) throw new Error(`אין משחקים לקורס "${slug}".`);
    coursePage(hub.course);
  }
} catch (err) {
  app.replaceChildren(h('p', { class: 'loading' }, err.message));
}

registerOffline();
