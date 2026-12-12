// @vitest-environment jsdom
/* global document, window -- this test runs in the jsdom environment */
/**
 * Wave 2, piece R6: the storyboard's three new helpers, pressed the way a child
 * presses them.
 *
 * C9 "🎲 Give me an idea" fills an empty panel and never touches the child's
 * words. C16 a fifth line of dialogue is never thrown away: it is moved into a
 * panel of its own, or the pages are not made until it has been. C22 a tap on a
 * cast name types "Name: " on a new line of the box the child used last.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Editor } from '../../src/core/editor.js';
import { registry } from '../../src/core/registry.js';
import { createComic } from '../../src/format/comic.js';
import { setup } from '../../src/packages/storyboard/index.js';
import { IDEAS, IDEA_STORAGE_KEY } from '../../src/packages/storyboard/ideas.js';
import { MAX_LINES_PER_BEAT } from '../../src/packages/storyboard/plan.js';

/** The sample's two characters, so a name can be tapped. */
function castComic() {
  const comic = createComic();
  comic.characters = [
    { id: 'char_jj', name: 'JJ', style: 'blocky', parts: { head: 'blocky-basic/head-01' }, colors: {} },
    { id: 'char_mikey', name: 'Mikey', style: 'blocky', parts: { head: 'blocky-basic/head-02' }, colors: {} },
  ];
  return comic;
}

/**
 * Set the package up and open it through its tool button.
 * @param {Editor} editor
 * @returns {() => void} the package's clean-up
 */
function openTool(editor) {
  const cleanUp = setup(editor);
  registry.get('storyboard').activate(editor);
  return cleanUp;
}

function dialog() {
  return document.querySelector('dialog.storyboard-dialog');
}

/** @param {Element} element @param {number} index */
function field(element, index) {
  return element.querySelectorAll('.storyboard-field')[index];
}

/** @param {HTMLTextAreaElement} box @param {string} text */
function type(box, text) {
  box.value = text;
  box.dispatchEvent(new window.Event('input'));
}

/** The card of one beat. @param {Element} box @param {number} index */
function card(box, index) {
  return box.querySelectorAll('.storyboard-beat')[index];
}

/** The draft this comic's board is kept in. @param {Editor} editor */
function draft(editor) {
  return JSON.parse(window.localStorage.getItem(`comic-studio:storyboard:${editor.comic.id}`));
}

const FIVE_LINES = 'JJ: One\nJJ: Two\nJJ: Three\nJJ: Four\nJJ: Five';

describe('storyboard: a story idea, the extra lines, the cast names', () => {
  /** @type {null | (() => void)} */
  let cleanUp = null;
  /** @type {Editor} */
  let editor = null;

  beforeEach(() => {
    while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
    window.localStorage.clear();
    editor = new Editor({ comic: castComic() });
    cleanUp = openTool(editor);
  });

  afterEach(() => {
    if (cleanUp) cleanUp();
    cleanUp = null;
  });

  // ---------------------------------------------------------------- C9 ---
  it('🎲 Give me an idea fills an empty panel, not the one being written', () => {
    const box = dialog();
    const idea = [...box.querySelectorAll('button')].find((b) => b.textContent === '🎲 Give me an idea');
    expect(idea).toBeTruthy();

    type(field(box, 0), 'A big splash');
    idea.click();

    // The child's own words are still there, word for word.
    expect(field(box, 0).value).toBe('A big splash');
    // The next empty panel has an idea in it, and so does the draft.
    const filled = field(box, 2).value;
    expect(IDEAS).toContain(filled);
    expect(draft(editor).beats[1].what).toBe(filled);
    // The box the idea landed in has the focus, so it can be changed at once.
    expect(document.activeElement).toBe(field(box, 2));
  });

  it('gives a different idea every time, and adds a panel when every one has words', () => {
    const box = dialog();
    const idea = [...box.querySelectorAll('button')].find((b) => b.textContent === '🎲 Give me an idea');
    // Three empty panels: three presses fill them, and the fourth adds one.
    for (let i = 0; i < 3; i += 1) idea.click();
    expect(box.querySelectorAll('.storyboard-beat')).toHaveLength(3);
    const filled = draft(editor).beats.map((beat) => beat.what);
    expect(filled.every((what) => IDEAS.includes(what))).toBe(true);
    expect(new Set(filled).size).toBe(3);
    idea.click();
    expect(box.querySelectorAll('.storyboard-beat')).toHaveLength(4);
  });

  it('runs through all the ideas before any of them comes round again', () => {
    const idea = [...dialog().querySelectorAll('button')].find((b) => b.textContent === '🎲 Give me an idea');
    for (let i = 0; i < IDEAS.length; i += 1) idea.click();
    const given = draft(editor).beats.map((beat) => beat.what);
    expect(given).toHaveLength(IDEAS.length);
    expect(new Set(given).size).toBe(IDEAS.length);
    expect(given.slice().sort()).toEqual(IDEAS.slice().sort());
    // The bag lives beside the story, so it lasts past this dialog.
    expect(JSON.parse(window.localStorage.getItem(IDEA_STORAGE_KEY))).toEqual([]);
  });

  it('never overwrites a beat that has any of the child’s words in it', () => {
    const box = dialog();
    type(field(box, 0), '');
    type(field(box, 1), 'JJ: Look, a map!');
    const idea = [...box.querySelectorAll('button')].find((b) => b.textContent === '🎲 Give me an idea');
    idea.click();
    // Panel 1 speaks but has no caption: it is not empty, so it is left alone.
    expect(field(box, 1).value).toBe('JJ: Look, a map!');
    expect(field(box, 0).value).toBe('');
    expect(IDEAS).toContain(field(box, 2).value);
  });

  // --------------------------------------------------------------- C16 ---
  it('offers the move only when more lines than fit are typed', () => {
    const box = dialog();
    const move = () => card(box, 0).querySelector('.storyboard-more-btn');
    expect(move().hidden).toBe(true);
    type(field(box, 1), 'JJ: One\nJJ: Two');
    expect(move().hidden).toBe(true);
    type(field(box, 1), FIVE_LINES);
    expect(move().hidden).toBe(false);
    expect(card(box, 0).querySelector('.storyboard-warn').hidden).toBe(false);
    // Closing the dialog keeps the whole draft, the extra lines with it, and the
    // offer is still there when the child comes back.
    box.querySelector('.storyboard-secondary').click();
    registry.get('storyboard').activate(editor);
    expect(field(box, 1).value).toBe(FIVE_LINES);
    expect(card(box, 0).querySelector('.storyboard-more-btn').hidden).toBe(false);
  });

  it('✂️ moves the extra lines into a panel of their own and keeps every one', () => {
    const box = dialog();
    type(field(box, 1), FIVE_LINES);
    card(box, 0).querySelector('.storyboard-more-btn').click();

    // Four lines stay, the fifth is in the new panel right after, in order.
    const cleared = field(box, 1).value.split('\n');
    expect(cleared).toEqual(['JJ: One', 'JJ: Two', 'JJ: Three', 'JJ: Four']);
    const moved = field(box, 3).value;
    expect(moved).toBe('JJ: Five');
    // The new panel is filled in the draft as well, so a close loses nothing.
    const saved = draft(editor);
    expect(saved.beats[0].text).toBe(['JJ: One', 'JJ: Two', 'JJ: Three', 'JJ: Four'].join('\n'));
    expect(saved.beats[1].text).toBe('JJ: Five');
    expect(saved.beats.length).toBe(4);
    // The panel it moved to has the focus.
    expect(document.activeElement).toBe(field(box, 3));

    // And the pages carry all five lines, four in one panel and one in the next.
    box.querySelector('.storyboard-primary').click();
    const page = editor.comic.pages[1];
    const said = page.objects.filter((one) => one.type === 'bubble').map((one) => one.text);
    // JJ is drawn in the panels, so the bubbles carry the words and the name is
    // not written twice.
    expect(said).toEqual(['One', 'Two', 'Three', 'Four', 'Five']);
  });

  it('will not make the pages while a line would be dropped, and keeps the draft', () => {
    const box = dialog();
    type(field(box, 1), FIVE_LINES);
    const pages = editor.comic.pages.length;
    box.querySelector('.storyboard-primary').click();
    // Nothing was made, and the child is told which button keeps the line.
    expect(editor.comic.pages.length).toBe(pages);
    expect(box.querySelector('.storyboard-msg').textContent).toMatch(/Move extra lines to a new panel/);
    expect(box.querySelector('dialog') === null).toBe(true);
    // The panel that needs the press is the one the child is pointed at.
    expect(document.activeElement).toBe(card(box, 0).querySelector('.storyboard-more-btn'));
    // The fifth line is still in the box and in the draft.
    expect(field(box, 1).value).toBe(FIVE_LINES);
    expect(draft(editor).beats[0].text).toBe(FIVE_LINES);
    // Moving them is all that stands between the child and their pages.
    card(box, 0).querySelector('.storyboard-more-btn').click();
    box.querySelector('.storyboard-primary').click();
    expect(editor.comic.pages.length).toBe(pages + 1);
  });

  // --------------------------------------------------------------- C22 ---
  it('shows one button for each character in the comic', () => {
    const box = dialog();
    const names = [...box.querySelectorAll('.storyboard-cast-btn')].map((b) => b.textContent);
    expect(names).toEqual(['JJ', 'Mikey']);
    expect(box.querySelector('.storyboard-cast-btn').getAttribute('aria-label')).toBe('Put JJ in the words');
  });

  it('types "Name: " on a new line of the box it is told to use', () => {
    const box = dialog();
    type(field(box, 1), 'JJ: Look, a map!');
    const mikey = [...box.querySelectorAll('.storyboard-cast-btn')].find((b) => b.textContent === 'Mikey');
    mikey.click();
    expect(field(box, 1).value).toBe('JJ: Look, a map!\nMikey: ');
    expect(document.activeElement).toBe(field(box, 1));
    // The draft keeps the half-written line, so closing loses nothing.
    expect(draft(editor).beats[0].text).toBe('JJ: Look, a map!\nMikey: ');
    // The name is one tap away from the words: typing on carries on the line.
    type(field(box, 1), `${field(box, 1).value}Treasure!`);
    expect(field(box, 1).value).toBe('JJ: Look, a map!\nMikey: Treasure!');
  });

  it('puts the name in the box used last, not always the first panel', () => {
    const box = dialog();
    type(field(box, 3), 'They dig a hole.');
    const jj = [...box.querySelectorAll('.storyboard-cast-btn')].find((b) => b.textContent === 'JJ');
    jj.click();
    expect(field(box, 3).value).toBe('They dig a hole.\nJJ: ');
    // Panel 1 was never touched.
    expect(field(box, 1).value).toBe('');
    // Named twice, the name goes on a line of its own each time.
    jj.click();
    expect(field(box, 3).value).toBe('They dig a hole.\nJJ: \nJJ: ');
  });

  it('with no characters yet, says how to make one instead of showing nothing', () => {
    if (cleanUp) cleanUp();
    cleanUp = null;
    window.localStorage.clear();
    editor = new Editor({ comic: createComic() });
    cleanUp = openTool(editor);
    const box = dialog();
    expect(box.querySelectorAll('.storyboard-cast-btn')).toHaveLength(0);
    const note = [...box.querySelectorAll('.storyboard-empty')].map((n) => n.textContent);
    expect(note).toContain('Make a character with 🧺 My stuff, then tap their name here.');
  });

  it('never takes a fifth line away when the words are only half in the panel', () => {
    // The cast buttons and the warning work on the same box, in any order.
    const box = dialog();
    type(field(box, 1), 'JJ: One\nJJ: Two\nJJ: Three\nJJ: Four');
    expect(card(box, 0).querySelector('.storyboard-more-btn').hidden).toBe(true);
    const mikey = [...box.querySelectorAll('.storyboard-cast-btn')].find((b) => b.textContent === 'Mikey');
    mikey.click();
    expect(card(box, 0).querySelector('.storyboard-more-btn').hidden).toBe(true);
    type(field(box, 1), `${field(box, 1).value}\nMikey: Five!`);
    expect(card(box, 0).querySelector('.storyboard-more-btn').hidden).toBe(false);
    expect(MAX_LINES_PER_BEAT).toBe(4);
  });
});
