// @vitest-environment jsdom
/* global document, setTimeout */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildStartRow, START_TEXT } from '../../src/packages/aipicture/charStart.js';

/**
 * A storage the row can use, exactly as localStorage behaves for these calls.
 * @param {Record<string, string>} [initial]
 */
function storageOf(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

/** The row, wired the way aipicture/index.js wires it. */
function rowOf(doc, storage = storageOf()) {
  return buildStartRow({
    doc,
    storage,
    comicId: 'comic-1',
    getForm: () => ({ who: 'a dragon', clothes: '', colours: '', pose: 'standing', style: 'cartoon' }),
    setForm: vi.fn(),
    onFilled: vi.fn(),
  });
}

/** Let the row's own MutationObserver run. */
const settle = () => new Promise((resolve) => { setTimeout(resolve, 0); });

const buttonNamed = (root, text) => [...root.querySelectorAll('button')].find((b) => b.textContent === text);

afterEach(() => { document.body.textContent = ''; });

describe('buildStartRow', () => {
  it('the words a child reads', () => {
    const { element } = rowOf(document);
    expect(START_TEXT.keep).toBe('⭐ Remember this character');
    expect(START_TEXT.use).toBe('⭐ Use my remembered one');
    expect(START_TEXT.blank).toBe('🧹 Empty the boxes');
    expect(START_TEXT.forget).toBe('Forget my saved character details');
    expect(buttonNamed(element, START_TEXT.keep)).toBeTruthy();
    expect(buttonNamed(element, START_TEXT.blank)).toBeTruthy();
    // No star yet: nothing to remember back.
    expect(buttonNamed(element, START_TEXT.use).hidden).toBe(true);
  });

  it('is not the dialog\'s action row, so the footer rule leaves it in the form', () => {
    const { element } = rowOf(document);
    expect(element.classList.contains('aipic-start')).toBe(true);
    // The dialog lifts every .aipic-actions row into the fixed footer.
    expect(element.classList.contains('aipic-actions')).toBe(false);
    expect(element.querySelectorAll('.aipic-actions')).toHaveLength(0);
  });

  it('the chips get a small heading of their own, and bring it with them', () => {
    const { element } = rowOf(document);
    const recents = element.querySelector('.aipic-start-recents');
    expect(recents.textContent).toContain('Ones I made before:');
    // Nothing made before: the heading and the chips both go away.
    expect(recents.hidden).toBe(true);
  });

  it('a chip shows the who words and fills the form', async () => {
    const history = {
      v: 1,
      comics: {
        'comic-1': [{
          id: 'e1',
          at: 10,
          mode: 'character',
          what: 'a dragon',
          text: 'words',
          character: { who: 'a dragon', clothes: '', colours: '', pose: 'standing', style: 'cartoon' },
        }],
      },
    };
    const setForm = vi.fn();
    const storage = storageOf({ 'comic-studio:ai-requests': JSON.stringify(history) });
    const { element } = buildStartRow({
      doc: document,
      storage,
      comicId: 'comic-1',
      getForm: () => ({ who: '', clothes: '', colours: '', pose: '', style: '' }),
      setForm,
      onFilled: vi.fn(),
    });
    const recents = element.querySelector('.aipic-start-recents');
    expect(recents.hidden).toBe(false);
    const chip = element.querySelector('[data-chip]');
    expect(chip.textContent).toBe('a dragon');
    chip.click();
    expect(setForm).toHaveBeenCalledWith({ who: 'a dragon', clothes: '', colours: '', pose: 'standing', style: 'cartoon' });
  });

  it('in the page: directly under the heading, with Forget last', async () => {
    const { element } = rowOf(document);
    // The order aipicture/index.js builds today: the row, then the heading.
    const form = document.createElement('div');
    form.className = 'aipic-body';
    form.append(element);
    const heading = document.createElement('p');
    heading.className = 'aipic-question';
    heading.textContent = '🧑 A character';
    const who = document.createElement('label');
    who.textContent = 'Who is it?';
    form.append(heading, who);
    document.body.append(form);
    await settle();

    expect(form.children[0]).toBe(heading);
    expect(form.children[1]).toBe(element);
    // Forget is the very bottom of the scrolling form, below every field.
    expect(form.lastElementChild.textContent).toBe(START_TEXT.forget);
    expect(buttonNamed(element, START_TEXT.forget)).toBeUndefined();
  });

  it('somewhere else in the page: nothing is moved', async () => {
    const { element } = rowOf(document);
    const form = document.createElement('div');
    form.className = 'somewhere-else';
    const other = document.createElement('p');
    other.className = 'aipic-tip';
    other.textContent = 'something else';
    form.append(element, other);
    document.body.append(form);
    await settle();
    expect(form.children[0]).toBe(element);
    expect(buttonNamed(element, START_TEXT.forget)).toBeTruthy();
  });
});
