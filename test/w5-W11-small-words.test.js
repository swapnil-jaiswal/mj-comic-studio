// @vitest-environment jsdom
/**
 * W11 small words: two bits of wording a child reads.
 *
 * N4 (DeepSeek): the Publish dialog's heading says what the button does —
 * "🌍 Put my comic on a website" — not that the comic is already online. The
 * promise "Anyone can view this" stays as a short visible line under the
 * heading, where a child reads it and the protected e2e specs find it by text.
 * The grown-up line under it is unchanged.
 *
 * N5 (Astra): the sample comic's story strip says "Episode 1" with no page
 * number (the story page is the second page, after the cover). Only the new
 * sample changes: a saved comic keeps its own title bar exactly as saved.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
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

    // The words a child sees as the heading.
    expect(heading.textContent).toBe('🌍 Put my comic on a website');
    expect(dialog.querySelector('.publish-text').textContent)
      .toBe('Ask a grown-up to check it and put it online.');
    dialog.remove();
  });

  it('says "Anyone can view this" as a visible line under the heading, not hidden', async () => {
    document.querySelectorAll('dialog.publish-dialog').forEach((dialog) => dialog.remove());
    const dialog = await openPublish();

    // The promise the protected e2e specs read by text is a real line a child
    // reads under the heading — not a clipped or aria-hidden leftover.
    const line = dialog.querySelector('.publish-view');
    expect(line).not.toBeNull();
    expect(line.textContent).toBe('Anyone can view this, once a grown-up puts it on the website.');
    expect(line.getAttribute('aria-hidden')).toBeNull();
    expect(line.hidden).toBe(false);
    expect(dialog.querySelector('.publish-title-old')).toBeNull();
    expect(dialog.querySelector('.publish-title').textContent).not.toContain('Anyone can view this');

    // Neither the line's class nor the dialog's stylesheet clips it: the old
    // 1 px hidden-span rules are gone. (The real box is measured in
    // e2e-mobile/w5-W11-small-words.spec.js; jsdom has no layout.)
    const css = readFileSync(`${process.cwd()}/src/ui/w5-W11.css`, 'utf8');
    expect(css).not.toMatch(/clip-path|position:\s*absolute/);
    expect(css).not.toContain('.publish-title-old');
    // The line sits under the heading and before the grown-up line.
    const order = [...dialog.children].map((el) => el.className);
    expect(order.indexOf('publish-title')).toBeLessThan(order.indexOf('publish-view'));
    expect(order.indexOf('publish-view')).toBeLessThan(order.indexOf('publish-text'));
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
