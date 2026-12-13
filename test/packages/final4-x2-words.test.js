// @vitest-environment jsdom
/**
 * Final-check round 4, piece X2: one word for the comic's own characters, and
 * the New comic form in "📚 My comics" speaking a child's words.
 *
 * - The picker says "Pick a character to add it." at the top (the dialog keeps
 *   its old accessible name, which the older specs look it up by), and the
 *   comic's own characters sit under an "In this comic" heading in the same
 *   style as "Ready-made" — a heading that is only there when there are some.
 * - The shape chooser's cards read "like a book", "like a film" and "like a
 *   photo" instead of the page's pixels, and the top button says where it goes
 *   back to: "◀ Back to my comics".
 */
import { describe, it, expect, afterEach } from 'vitest';
import { Editor } from '../../src/core/editor.js';
import { createComic } from '../../src/format/comic.js';
import { registry } from '../../src/core/registry.js';
import { setup as setupCharacters } from '../../src/packages/characters/index.js';
import { createShapeChooser } from '../../src/packages/shapes/chooser.js';

/** A comic whose own characters are the ones given. */
function comicWith(names) {
  const comic = createComic('Test', 'tall');
  for (const name of names) comic.characters.push({ id: `char_${name.toLowerCase()}`, name, style: 'blocky' });
  return new Editor({ comic });
}

describe('the character picker words', () => {
  /** @type {(() => void)[]} */
  const stops = [];

  afterEach(() => {
    while (stops.length) stops.pop()();
    document.body.innerHTML = '';
  });

  it('tells the child to pick one, and keeps the dialog name the tests use', () => {
    const editor = comicWith(['JJ']);
    stops.push(setupCharacters(editor));
    registry.get('character').activate(editor);

    const picker = document.querySelector('.characters-pop[role="dialog"]');
    expect(picker).not.toBeNull();
    expect(picker.querySelector('.characters-head').textContent).toContain('Pick a character to add it.');
    expect(picker.querySelector('.characters-head').textContent).not.toContain('Add a character');
    // The accessible name is what e2e/ and this app's own specs ask for.
    expect(picker.getAttribute('aria-label')).toBe('Add a character');
  });

  it('puts an "In this comic" heading over the comic\'s own characters', () => {
    const editor = comicWith(['JJ', 'Mickey']);
    stops.push(setupCharacters(editor));
    registry.get('character').activate(editor);

    const cards = document.querySelector('.characters-pop .characters-cards');
    const headings = [...cards.querySelectorAll('.characters-heading')].map((h) => h.textContent);
    expect(headings).toEqual(['In this comic', 'Ready-made']);

    // The heading comes before the comic's own cards, and "Ready-made" after.
    const first = [...cards.children].indexOf(cards.querySelector('.characters-heading'));
    const jj = [...cards.children].findIndex((c) => c.querySelector('[aria-label="🧍 JJ"]'));
    const readyAt = [...cards.children].findIndex((c) => c.textContent === 'Ready-made');
    expect(first).toBe(0);
    expect(jj).toBeGreaterThan(first);
    expect(readyAt).toBeGreaterThan(jj);

    // Both headings are the same kind of element, so they look alike.
    const headingsEls = cards.querySelectorAll('.characters-heading');
    expect(headingsEls[0].tagName).toBe(headingsEls[1].tagName);
    expect(headingsEls[0].className).toBe('characters-heading');
  });

  it('leaves the heading out when the comic has no characters of its own', () => {
    const editor = comicWith([]);
    stops.push(setupCharacters(editor));
    registry.get('character').activate(editor);

    const cards = document.querySelector('.characters-pop .characters-cards');
    const headings = [...cards.querySelectorAll('.characters-heading')].map((h) => h.textContent);
    expect(headings).toEqual(['Ready-made']);
    expect(cards.textContent).not.toContain('In this comic');
  });
});

describe('the New comic form words', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('says what each shape is like instead of its pixels', () => {
    const chooser = createShapeChooser();
    document.body.append(chooser.element);

    const sizes = [...chooser.element.querySelectorAll('.choose-card-size')].map((s) => s.textContent);
    expect(sizes).toEqual(['like a book', 'like a film', 'like a photo']);
    expect(chooser.element.textContent).not.toMatch(/1240|1760|990/);
    // The shape's name is still on the card above it.
    const names = [...chooser.element.querySelectorAll('.choose-card-name')].map((s) => s.textContent);
    expect(names).toEqual(['Tall', 'Wide', 'Square']);
  });

  it('turns the top Cancel into "Back to my comics", with the same work behind it', () => {
    let backs = 0;
    const chooser = createShapeChooser({ onCancel: () => { backs += 1; } });
    document.body.append(chooser.element);

    const cancel = chooser.element.querySelector('.choose-cancel');
    expect(cancel.textContent).toBe('◀ Back to my comics');
    cancel.click();
    expect(backs).toBe(1);
  });

  it('has no Cancel button where there is nothing to go back to', () => {
    const chooser = createShapeChooser();
    document.body.append(chooser.element);
    expect(chooser.element.querySelector('.choose-cancel')).toBeNull();
  });
});
