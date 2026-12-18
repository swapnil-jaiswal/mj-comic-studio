// @vitest-environment jsdom
/**
 * F5 piece F4: the laptop tool rail's short tile names and key badges.
 *
 * A tile with a long name keeps the tool's full words as its own text and
 * accessible name (so a protected spec still reads "✨ Make with ChatGPT"),
 * draws short words from data-short on a laptop, and keeps the full name as
 * its tooltip. A tile whose own name already fits is left as it was.
 */
import { describe, it, expect } from 'vitest';
import { renderToolRail, shortLabel, toolTile } from '../../src/ui/toolRail.js';

const tools = [
  { id: 'bubble', label: 'Bubble', icon: '💬', group: 'add', order: 10, shortcut: 'b' },
  { id: 'ai-picture', label: 'Make with ChatGPT', icon: '✨', group: 'add', order: 44 },
  { id: 'block-stickers', label: 'Block stickers', icon: '🧊', group: 'add', order: 60 },
  { id: 'change-shape', label: 'Change shape', icon: '📐', group: 'page', order: 8 },
  { id: 'panel-colour', label: 'Panel colour', icon: '🎨', group: 'page', order: 12 },
  { id: 'read', label: 'Read my comic', icon: '📖', group: 'page', order: 40, shortcut: 'r' },
];

describe('shortLabel', () => {
  it('names the short words for the five long tools, by tool id', () => {
    const map = Object.fromEntries(tools.map((t) => [t.id, shortLabel(t)]));
    expect(map).toEqual({
      bubble: null,
      'ai-picture': 'ChatGPT',
      'block-stickers': 'Blocks',
      'change-shape': 'Page shape',
      'panel-colour': 'Colour',
      read: 'Read it',
    });
  });
});

describe('the short-word tiles', () => {
  it('keeps the full words as the tile text and accessible name', () => {
    const tile = toolTile(tools[1]);
    const label = tile.querySelector('.tool-label');
    expect(tile.textContent).toBe('✨ Make with ChatGPT');
    expect(label.textContent).toBe('Make with ChatGPT');
    expect(tile.getAttribute('aria-label')).toBe('✨ Make with ChatGPT');
  });

  it('carries the short word on the label for the laptop stylesheet', () => {
    const label = toolTile(tools[3]).querySelector('.tool-label');
    expect(label.classList.contains('tool-short')).toBe(true);
    expect(label.dataset.short).toBe('Page shape');
  });

  it('keeps the full name in the tooltip, with the key when the tool has one', () => {
    expect(toolTile(tools[1]).title).toBe('Make with ChatGPT');
    expect(toolTile(tools[5]).title).toBe('Read my comic (Shortcut: R)');
  });

  it('shows the key badge box for a keyed short tool, still hidden from a screen reader', () => {
    const tile = toolTile(tools[5]);
    const badge = tile.querySelector('.tool-key');
    expect(badge.dataset.key).toBe('R');
    expect(badge.getAttribute('aria-hidden')).toBe('true');
  });

  it('leaves a tile whose own name fits exactly as it was', () => {
    const tile = toolTile(tools[0]);
    const label = tile.querySelector('.tool-label');
    expect(label.classList.contains('tool-short')).toBe(false);
    expect(tile.textContent).toBe('💬 Bubble');
    expect(tile.title).toBe('Shortcut: B');
    expect(tile.hasAttribute('aria-label')).toBe(false);
  });

  it('draws every tile in the rail with the short words it maps to', () => {
    document.body.innerHTML = '<nav class="tools" id="tools"></nav>';
    const nav = document.getElementById('tools');
    renderToolRail(nav, tools, { onPick: () => {} });
    for (const tool of tools) {
      const tile = nav.querySelector(`[data-tool="${tool.id}"]`);
      expect(tile.textContent).toBe(`${tool.icon} ${tool.label}`);
    }
  });
});
