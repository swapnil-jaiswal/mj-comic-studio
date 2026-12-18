// @vitest-environment jsdom
/**
 * W9 / Fable N4: the Panel colour box ends above the page strip on the laptop.
 *
 * The box's own stylesheet is written in src/packages/panels/colour.js. Here
 * (in jsdom, where there is no layout) the checks read the rules and the DOM
 * the real tool builds when it is activated: the two last choices sit in one
 * row and are free to share it, the box's tallest allowed height leaves the
 * bottom 7rem page strip clear at 1366 x 768, and the grey hint is short
 * enough to be one line. e2e-mobile/w5-panel-colour.spec.js measures the real
 * pixels in a browser.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { Editor } from '../../src/core/editor.js';
import { createComic, createPage } from '../../src/format/comic.js';
import { addPage } from '../../src/core/edits.js';
import { registry } from '../../src/core/registry.js';
import '../../src/packages/panels/colour.js';

/** Open the real popover for a fresh one-page comic and give back its box. */
function openPopover() {
  const comic = createComic();
  const editor = new Editor({ comic });
  const page = createPage('story', '2');
  editor.stack.execute(addPage(comic, page));
  editor.setCurrentPage(page.id);
  registry.get('panel-colour').activate(editor);
  return document.querySelector('.panels-colour-popover');
}

afterEach(() => {
  registry.get('panel-colour').deactivate();
  document.body.innerHTML = '';
  document.getElementById('panels-colour-styles')?.remove();
});

describe('W9: the Panel colour box ends above the page strip', () => {
  it('puts "Sky and ground" and "No colour" in one row that lets them share it', () => {
    const popover = openPopover();
    const more = popover.querySelector('.panels-colour-more');
    const choices = [...more.querySelectorAll('button')];
    // The protected e2e/panel-colour.spec.js reads these two by these words.
    expect(choices.map((b) => b.textContent)).toEqual(['🌤️ Sky and ground', '🚫 No colour']);
    // Both are in the one flex row, and the rule lets each take the width its
    // own words need instead of forcing every .panels-colour-wide to 100%.
    const css = document.getElementById('panels-colour-styles').textContent;
    const rule = css.match(/\.panels-colour-more \.panels-colour-wide\s*\{([^}]*)\}/);
    expect(rule).toBeTruthy();
    expect(rule[1]).toMatch(/flex:\s*1 1 auto/);
    expect(rule[1]).toMatch(/width:\s*auto/);
  });

  it('is never taller than the room above the 7rem strip at 1366 x 768', () => {
    openPopover();
    const css = document.getElementById('panels-colour-styles').textContent;
    const box = css.match(/\.panels-colour-popover\s*\{([^}]*)\}/)[1];
    const topRem = Number(box.match(/top:\s*([\d.]+)rem/)[1]);
    const max = box.match(/max-height:\s*calc\(100vh\s*-\s*([\d.]+)rem\)/);
    expect(max, 'the max-height no longer leaves room for the page strip').toBeTruthy();
    const viewportHeight = 768;
    const stripHeight = 7 * 16; // src/ui/app.css: grid-template-rows auto 1fr 7rem
    const bottom = topRem * 16 + (viewportHeight - Number(max[1]) * 16);
    expect(bottom).toBeLessThanOrEqual(viewportHeight - stripHeight);
    // A wider box gave the two choices their room; six swatches still fit a row.
    expect(box).toMatch(/width:\s*24rem/);
  });

  it('keeps the grey hint to one short line', () => {
    const popover = openPopover();
    const note = popover.querySelector('.panels-colour-note');
    expect(note.textContent.length).toBeLessThanOrEqual(34);
    expect(note.textContent).not.toContain(',');
    expect(note.textContent).toMatch(/behind your pictures\.$/);
  });
});
