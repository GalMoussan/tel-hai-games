// Pieces every shared page shows: the note that the content is AI-generated and unchecked, a way back
// to the course's games, and a feedback button that writes to the owner.
import { h } from './dom.js';
import { isSingle } from './packs.js';

export const FEEDBACK_TO = 'gal.moussan@iasanorth.org.il';

export function aiNote() {
  return h('p', { class: 'ai-note', role: 'note', 'data-check': 'ai-note' },
    'התוכן כאן נוצר אוטומטית בעזרת בינה מלאכותית מתוך תמלולי השיעורים, ועדיין לא נבדק. ייתכנו בו טעויות: כשמשהו נראה לא נכון, החומר של הקורס קובע.');
}

/** Back to the course's games; nothing in a single-file export, where there is no hub. */
export function hubLink(course, depth = '../../') {
  if (isSingle()) return null;
  return h('a', { class: 'btn quiet hub-link', 'data-check': 'hub', href: `${depth}hub/?course=${encodeURIComponent(course)}` }, 'לכל המשחקים');
}

/** Opens a mail to the owner with the course and the game in the subject. */
export function feedbackLink(courseName, gameName = '') {
  const subject = `משוב על המשחקים${gameName ? `: ${gameName}` : ''} (${courseName})`;
  const body = 'מה עבד? מה היה מבלבל? ראית טעות בתוכן? (אפשר להעתיק לכאן את הפתק או את המצב)\n\n';
  return h('a', { class: 'btn quiet feedback-link', 'data-check': 'feedback', href: `mailto:${FEEDBACK_TO}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` }, 'שליחת משוב');
}
