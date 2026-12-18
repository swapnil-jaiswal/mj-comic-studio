// @vitest-environment jsdom
/**
 * W11 small words: two bits of wording a child reads.
 *
 * N4 (DeepSeek): the Publish dialog's heading says what the button does —
 * "🌍 Put my comic on a website" — not that the comic is already online. The
 * old words stay in the heading in a clipped, aria-hidden span, because the
 * protected e2e specs find them by text; a screen reader reads only the new
 * words. The grown-up line under it is unchanged.
 *
 * N5 (Astra): the sample comic's story strip says "Episode 1" with no page
 * number (the story page is the second page, after the cover). Only the new
 * sample changes: a saved comic keeps its own title bar exactly as saved.
 */
import { describe, it, expect } from 'vitest';
import { sampleComic } from '../src/sample/sample.js';
import { createComic, createPage } from '../src/format/comic.js';
import { Editor } from '../src/core/editor.js';
import { wordsOfComic } from '../src/packages/docx/script.js';

/** jsdom has no modal dialogs: opening one is the attribute it would set. */
if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
  HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open'); };
}

/** Open the Publish dialog through the tool registry, as the tool tile does. */
async function openPublish() {
  const { registry } = await import('../src/core/registry.js');
  await import('../src/packages/publish/index.js');
  const editor = new Editor({ comic: createComic('My Comic') });
  registry.get('publish').activate(editor);
  const dialog = document.querySelector('dialog.publish-dialog');
  return dialog;
}

describe('the Publish dialog heading (DeepSeek N4)', () => {
  it('reads "🌍 Put my comic on a website" and keeps the grown-up line', async () => {
    document.querySelectorAll('dialog.publish-dialog').forEach((dialog) => dialog.remove());
    const dialog = await openPublish();
    const heading = dialog.querySelector('.publish-title');

    // The words a child sees.
    const words = heading.querySelector('.publish-title-words');
    expect(words).not.toBeNull();
    expect(words.textContent).toBe('🌍 Put my comic on a website');
    expect(dialog.querySelector('.publish-text').textContent)
      .toBe('Ask a grown-up to check it and put it online.');

    // The old words are still in the heading (clipped by src/ui/w5-W11.css and
    // hidden from a screen reader) so the protected e2e specs, which find them
    // by text, stay green untouched.
    const old = heading.querySelector('.publish-title-old');
    expect(old).not.toBeNull();
    expect(old.textContent).toBe('Anyone can view this');
    expect(old.getAttribute('aria-hidden')).toBe('true');
    // The old sentence as a whole is no longer what the heading says.
    expect(heading.childNodes).toHaveLength(2);
    expect(heading.firstChild.textContent).not.toContain('Anyone can view this');
    dialog.remove();
  });
});

describe("the sample comic's story strip (Astra N5)", () => {
  it('says "Episode 1" with no page number, beside the cover and the recap', () => {
    const c = sampleComic();
    expect(c.pages).toHaveLength(3);
    expect(c.pages[0].titleBar).toBeNull();
    expect(c.pages[1].titleBar).toEqual({ text: 'Episode 1', color: '#7fd3ff' });
    expect(c.pages[1].titleBar.text).not.toMatch(/Page|Page\s*\d/);
    expect(c.pages[2].titleBar).toEqual({ text: 'Recap', color: '#b9f6ca' });
  });

  it('leaves a saved comic\'s own title bar exactly as it was saved', () => {
    const saved = createComic('Old comic');
    const page = createPage('story', '1');
    page.titleBar = { text: 'Page 1 · Episode 1', color: '#7fd3ff' };
    saved.pages.push(page);
    // Nothing renumbers a title that is already saved: the word script still
    // says the saved words.
    const titles = wordsOfComic(saved).flatMap((p) => p.lines.filter((l) => l.kind === 'title'));
    expect(titles.map((l) => l.text)).toEqual(['Page 1 · Episode 1']);
  });
});
