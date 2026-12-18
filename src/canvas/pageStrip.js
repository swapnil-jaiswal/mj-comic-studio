/**
 * The page thumbnails at the bottom of the screen (plan B4).
 * Only the current page is live; others are small cached JPEGs.
 *
 * On a phone the same strip is a tray (src/ui/mobile-pages.css): the Pages
 * button in the shell sends `comic:open-pages` and the tray opens over the
 * page, with words beside every button. The laptop strip is exactly as it was:
 * the same buttons, the same labels, and nothing new on screen.
 */
import { createPage } from '../format/comic.js';
import { addPage, movePage, removePage } from '../core/edits.js';
import { duplicatePage } from '../core/pageCopy.js';
import { renderPageImage } from './view.js';
// C3: the laptop strip's own layout (the pinned buttons and the scrolling row
// of pictures). Every rule in it sits inside the laptop's query, so a phone
// gets none of it.
import '../ui/w2-R2.css';
// F5: the laptop strip's delete button names the current page, with a fixed
// two-digit slot so the pinned buttons stay in one place.
import '../ui/f5-F5.css';
// The phone tray's look (src/ui/mobile-pages.css) arrives with every other
// mobile stylesheet from src/main.js's one eager glob, in a known order; a
// laptop gets none of it, because every rule sits inside the phone query.

/** A phone as the stylesheets mean it: a narrow screen or a short one. */
export const PHONE_QUERY = '(max-width: 700px), (max-height: 500px)';

/**
 * Has the child asked the system for less movement? A page strip that slides
 * itself into view is a jump instead of a glide when they have.
 * @returns {boolean}
 */
function prefersLessMotion() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

/**
 * Is this window a phone? Never the user agent, and never a thrown error: a
 * browser or a test without matchMedia simply answers "no".
 * @returns {boolean}
 */
function looksLikePhone() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(PHONE_QUERY).matches
    : false;
}

/**
 * Where the current page is in the comic (0 when it is not in it).
 * @param {object} editor
 * @returns {number}
 */
function pageIndex(editor) {
  const at = editor.comic.pages.findIndex((p) => p.id === editor.currentPageId);
  return at < 0 ? 0 : at;
}

/**
 * "2/3" for the second of three pages: what the shell's ◂ Pages 2/3 ▸ shows.
 * @param {object} editor
 * @returns {string}
 */
export function pageLabel(editor) {
  return `${pageIndex(editor) + 1}/${editor.comic.pages.length}`;
}

/**
 * Go one page on. Stops at the last page (no wrap: a child pressing ▸ at the
 * end should stay put, not jump back to page one).
 * @param {object} editor
 * @returns {boolean} true when the page changed
 */
export function nextPage(editor) {
  const pages = editor.comic.pages;
  const at = pageIndex(editor);
  if (at >= pages.length - 1) return false;
  editor.setCurrentPage(pages[at + 1].id);
  return true;
}

/**
 * Go one page back. Stops at the first page.
 * @param {object} editor
 * @returns {boolean} true when the page changed
 */
export function prevPage(editor) {
  const pages = editor.comic.pages;
  const at = pageIndex(editor);
  if (at <= 0) return false;
  editor.setCurrentPage(pages[at - 1].id);
  return true;
}

/** The room two page pictures need in the strip, with its gaps, in pixels. */
const TWO_PAGES = 190;

export class PageStrip {
  /**
   * @param {import('../core/editor.js').Editor} editor
   * @param {import('./view.js').CanvasView} view
   * @param {HTMLElement} el
   */
  constructor(editor, view, el) {
    this.editor = editor;
    this.view = view;
    this.el = el;
    /** @type {Map<string, string>} page id to JPEG data URL */
    this.thumbs = new Map();
    this.timer = 0;
    this.lastKey = '';
    this.queue = Promise.resolve();
    /** Makes room for the message line (watchStatusLine). @type {(() => void) | null} */
    this.placeNote = null;
    /**
     * The laptop's scrolling row of pictures (C3); null on a phone, whose tray
     * scrolls as a whole. The pinned buttons are never inside it.
     * @type {HTMLElement | null}
     */
    this.scroller = null;
    /** Where those pictures are scrolled to, kept over a rebuild of the row. */
    this.scrollLeft = 0;
    /** The page the strip was last scrolled to, so a rebuild does not move it. */
    this.lastCurrent = '';
    /** True once the message line is being watched (a laptop only). */
    this.statusWatched = false;
    /**
     * The laptop's stable slot for the app's message line, to the left of the
     * pinned buttons (N1); null on a phone. The buttons never move when a note
     * shows or clears, because the room for the note is always kept.
     * @type {HTMLElement | null}
     */
    this.noteSlot = null;
    /** True when this window is a phone, so the strip is a tray. */
    this.mobile = looksLikePhone();
    /** True while the tray is open (a phone only; always false on a laptop). */
    this.open = false;
    this.el.dataset.open = 'false';
    // The phone shell reaches the strip through the editor (and through
    // nextPage/prevPage/pageLabel above), so ◂ Pages 2/3 ▸ steps the page
    // without opening the tray.
    /** @type {object} */ (this.editor).pageStrip = this;
    // The same handle on the element, so a test (or the shell) can reach the
    // strip from the page without holding the editor.
    /** @type {object} */ (this.el).pageStrip = this;

    view.stage.addEventListener('page-rendered', (e) => this.refreshCurrent(e.detail.pageId));
    view.stage.addEventListener('page-changed', (e) => { this.thumbs.delete(e.detail.pageId); this.render(); });
    editor.on('comic', () => { this.thumbs.clear(); this.lastKey = ''; this.render(); });
    editor.on('page', () => this.render());
    editor.on('change', (change) => {
      // A change to a character can show on every page.
      if (change && change.command && change.command.affectsAllPages && change.type !== 'clear') {
        for (const id of [...this.thumbs.keys()]) if (id !== editor.currentPageId) this.thumbs.delete(id);
      }
      this.render();
    });

    // The phone shell's Pages button opens the tray ({ toggle: true } makes the
    // same button close it again).
    window.addEventListener('comic:open-pages', (e) => {
      const detail = /** @type {CustomEvent} */ (e).detail;
      if (detail && detail.toggle === true) this.toggleTray();
      else this.openTray();
    });
    // Only one sheet at a time: the dock (or any other sheet) takes the tray
    // away, and the tray says so when it opens, so they can do the same.
    // The name arrives as `id` from the shell and the dock, and as `name` from
    // an older piece's spelling; the join-up accepts both.
    window.addEventListener('comic:sheet-open', (e) => {
      const detail = /** @type {CustomEvent} */ (e).detail;
      const name = detail && typeof detail === 'object' ? (detail.id || detail.name) : '';
      if (this.open && name !== 'pages') this.closeTray();
    });
    document.addEventListener('keydown', (e) => {
      if (this.open && (e.key === 'Escape' || e.key === 'Esc')) this.closeTray();
    });
    // A tap on the page (anywhere but the tray) puts the tray away.
    document.addEventListener('pointerdown', (e) => {
      if (!this.open) return;
      const target = /** @type {Node | null} */ (e.target);
      if (target && this.el.contains(target)) return;
      this.closeTray();
    });
    this.watchPhone();
    this.render();
    // The app's message line (src/ui/app.css: `.status`) is fixed over the
    // right-hand end of the strip, which is now where the page buttons are:
    // while it is on screen they stand beside it rather than under it (C3).
    // Watched after the first render, so the slot it measures already exists.
    if (!this.mobile) this.watchStatusLine();
  }

  /**
   * Keep the pinned buttons clear of the app's message line (C3, N1).
   *
   * The line is drawn by src/main.js and sits down in the strip's own row, so
   * a sticky message would cover the buttons exactly when a child most wants
   * them. Before N1 the room it needed was taken off the pinned buttons, so the
   * buttons jumped left whenever a note showed and back when it cleared. Now a
   * a stable slot to the left of the buttons (`.pages-note-slot`) opens while a
   * note is showing (never wider than the strip can spare beside the buttons),
   * and the message line is placed in it: the buttons never move, and the note
   * never covers the buttons or the page pictures (src/ui/w2-R2.css). With no
   * note the slot takes no room, so the pictures keep the whole row. The slot
   * is at most the message line's own widest size (src/ui/app.css: `.status`
   * max-width 26rem), in the root font size.
   *
   * On a narrow laptop-style window (a tablet) there is no room for the slot in
   * the row, so the slot stays closed and the message line is placed just above
   * the strip (--w2-R2-note-bottom), clear of the buttons and pictures. While
   * the strip is not on screen (drawing, the reader) the message line is left
   * alone too.
   */
  watchStatusLine() {
    if (this.statusWatched) return;
    if (typeof document === 'undefined' || typeof MutationObserver !== 'function') return;
    const line = document.getElementById('status');
    if (!line) return;
    this.statusWatched = true;
    const place = () => {
      const strip = this.el.getBoundingClientRect();
      const slotEl = this.noteSlot;
      const root = document.documentElement;
      if (strip.width <= 0 || !slotEl) {
        this.el.style.setProperty('--w2-R2-slot', '0px');
        if (slotEl) slotEl.hidden = true;
        line.style.setProperty('--w2-R2-note-right', '0.5rem');
        line.style.removeProperty('--w2-R2-note-bottom');
        return;
      }
      const pinned = this.el.querySelector('.pages-pinned');
      const buttons = pinned ? pinned.getBoundingClientRect().width : 0;
      const rem = Number.parseFloat(getComputedStyle(root).fontSize) || 16;
      const gap = Math.round(0.5 * rem);
      // The message line's own widest size (app.css `.status`: 26rem), and the
      // narrowest slot worth opening in the row.
      const widest = Math.round(26 * rem);
      const narrowest = Math.round(20 * rem);
      // What the strip can spare beside the pinned buttons while two page
      // pictures still fit (Opus MEDIUM 5): the slot never takes more than that,
      // and it only opens while a note is actually showing, so with no note the
      // pictures have the whole row and the pinned buttons stay where they are.
      const spare = strip.width - 2 * gap - buttons - 2 * gap - TWO_PAGES;
      const slot = Math.min(widest, spare);
      const lineShowing = !line.hidden && String(line.textContent || '').trim() !== '';
      const showSlot = lineShowing && slot >= narrowest;
      this.el.style.setProperty('--w2-R2-slot', showSlot ? `${slot}px` : '0px');
      slotEl.hidden = !showSlot;
      if (!showSlot) {
        line.style.removeProperty('--w2-R2-note-max');
        // No room for the slot in the row (a tablet, or a phone turned into a
        // laptop window): the note sits just above the strip, the same look,
        // clear of the pinned buttons and the page pictures (Sol M6).
        line.style.setProperty('--w2-R2-note-right', '0.5rem');
        if (lineShowing) {
          const viewHeight = window.innerHeight || root.clientHeight || 0;
          const above = Math.max(0, Math.round(viewHeight - strip.top + gap));
          line.style.setProperty('--w2-R2-note-bottom', `${above}px`);
        } else {
          line.style.removeProperty('--w2-R2-note-bottom');
        }
        return;
      }
      // (The place is set on the message line itself, never on <html>: the
      // laptop keeps no style of its own on the page's root.)
      // The note's right edge lines up with the slot's right edge, so it sits
      // in the slot, beside the buttons, never over them or the pictures.
      const box = slotEl.getBoundingClientRect();
      const viewport = root.clientWidth || window.innerWidth;
      const right = Math.max(0, Math.round(viewport - box.right));
      line.style.setProperty('--w2-R2-note-right', `${right}px`);
      line.style.setProperty('--w2-R2-note-max', `${slot}px`);
      line.style.removeProperty('--w2-R2-note-bottom');
    };
    this.placeNote = place;
    new MutationObserver(place).observe(line, {
      attributes: true,
      attributeFilter: ['hidden'],
      childList: true,
      subtree: true,
      characterData: true,
    });
    // The line keeps its box, but its words change its width.
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(place).observe(line);
      // The strip itself hides (drawing, the reader, a turned screen).
      new ResizeObserver(place).observe(this.el);
    }
    // A narrower window moves the line too (it is fixed to the right edge).
    if (typeof window !== 'undefined') window.addEventListener('resize', place);
    place();
  }

  /** Follow the media query the phone stylesheet uses, so a turned tablet is right. */
  watchPhone() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const list = window.matchMedia(PHONE_QUERY);
    const onChange = (e) => this.setPhone(e.matches);
    if (list.addEventListener) list.addEventListener('change', onChange);
    else if (list.addListener) list.addListener(onChange);
  }

  /**
   * Turn the tray on or off with the window (called by the media query, and by
   * a test). Turning it off closes it and takes the phone's words away.
   * @param {boolean} flag
   */
  setPhone(flag) {
    const next = Boolean(flag);
    if (next === this.mobile) return;
    // A tray that was open is being dropped without closeTray(): say so with
    // the same two events closeTray() sends, or the dock (and any other sheet
    // standing aside for `pages`) waits for a close that never comes and stays
    // hidden for good after a tablet is turned.
    const wasOpen = this.open;
    this.mobile = next;
    this.open = false;
    this.el.dataset.open = 'false';
    this.lastKey = '';
    if (wasOpen) this.announceClosed();
    // A window turned from a phone into a laptop gets the strip's own habits.
    // render() builds the laptop strip and its note slot first, then the note
    // is placed at once (DeepSeek LOW), before the first message arrives.
    this.render();
    if (!next) {
      this.watchStatusLine();
      if (this.placeNote) this.placeNote();
    }
  }

  /** True while the tray is on screen. */
  get trayOpen() {
    return this.open;
  }

  /** Open the pages tray (phones only; a laptop has no tray). */
  openTray() {
    if (!this.mobile || this.open) return;
    this.open = true;
    this.el.dataset.open = 'true';
    // Tell the dock and the shell (and any other sheet) that this one is open,
    // under both names the pieces were written to read.
    this.el.dispatchEvent(new CustomEvent('comic:sheet-open', {
      bubbles: true,
      detail: { id: 'pages', name: 'pages', el: this.el },
    }));
  }

  /** Put the tray away. */
  closeTray() {
    if (!this.open) return;
    this.open = false;
    this.el.dataset.open = 'false';
    this.announceClosed();
  }

  /**
   * Say the tray closed, under both spellings, so every listener hears it once.
   * Used by closeTray() and by a screen that takes the tray away (setPhone).
   */
  announceClosed() {
    const detail = { id: 'pages', name: 'pages', el: this.el };
    this.el.dispatchEvent(new CustomEvent('comic:sheet-closed', { bubbles: true, detail }));
    this.el.dispatchEvent(new CustomEvent('comic:sheet-close', { bubbles: true, detail }));
  }

  /** The Pages button again: open if closed, closed if open. */
  toggleTray() {
    if (this.open) this.closeTray();
    else this.openTray();
  }

  /** One page on, for the shell's ▸ (see nextPage above). */
  nextPage() {
    return nextPage(this.editor);
  }

  /** One page back, for the shell's ◂ (see prevPage above). */
  prevPage() {
    return prevPage(this.editor);
  }

  /** "2/3", for the shell's Pages button (see pageLabel above). */
  pageLabel() {
    return pageLabel(this.editor);
  }

  refreshCurrent(pageId, attempt = 0) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (pageId !== this.editor.currentPageId) return;
      const url = this.view.thumbnail();
      if (!url) {
        // Mid-drag: try again soon, but not for ever (the next change retries).
        if (attempt < 20) this.refreshCurrent(pageId, attempt + 1);
        return;
      }
      this.thumbs.set(pageId, url);
      this.render();
    }, 300);
  }

  render() {
    const { comic, currentPageId } = this.editor;
    const ids = new Set(comic.pages.map((p) => p.id));
    for (const id of [...this.thumbs.keys()]) if (!ids.has(id)) this.thumbs.delete(id);
    // Rebuild the buttons only when the pages or the current page change;
    // typing on a page just updates its picture (keeps typing smooth).
    const key = `${currentPageId}|${comic.pages.map((p) => p.id).join(',')}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.build();
    }
    for (const b of this.el.querySelectorAll('.page-thumb')) {
      const page = comic.pages.find((p) => p.id === b.dataset.pageId);
      if (!page) continue;
      const url = this.thumbs.get(page.id);
      let img = b.querySelector('img');
      if (url) {
        if (!img) {
          img = document.createElement('img');
          img.alt = '';
          b.prepend(img);
        }
        if (img.src !== url) img.src = url;
      } else {
        this.makeThumb(page);
      }
    }
    // Undo can happen anywhere (the top bar, a key on a keyboard), so the
    // tray's own Undo follows the stack rather than only the page list.
    const undo = this.el.querySelector('[data-page-action="undo"]');
    if (undo) /** @type {HTMLButtonElement} */ (undo).disabled = !this.editor.stack.canUndo;
  }

  /** The row above the pages on a phone: what this is, which page, and Done. */
  makeHead(at) {
    const head = document.createElement('div');
    head.className = 'pages-head';
    const title = document.createElement('span');
    title.className = 'pages-title';
    title.textContent = 'Pages';
    const count = document.createElement('span');
    count.className = 'pages-count';
    count.textContent = `Page ${at + 1} of ${this.editor.comic.pages.length}`;
    const done = document.createElement('button');
    done.type = 'button';
    done.className = 'pages-done';
    done.textContent = '✅ Done';
    done.addEventListener('click', () => this.closeTray());
    head.append(title, count, done);
    return head;
  }

  /** Make the page buttons and the page actions. */
  build() {
    const { comic, currentPageId } = this.editor;
    this.el.textContent = '';
    const at = comic.pages.findIndex((p) => p.id === currentPageId);
    // On a phone the pages wrap into a grid and the buttons get words, so a
    // child can read them; the laptop keeps one row and its short labels.
    /** @type {HTMLElement} */
    let pagesBox = this.el;
    /** @type {HTMLElement} */
    let actionsBox = this.el;
    if (this.mobile) {
      this.el.append(this.makeHead(at));
      pagesBox = document.createElement('div');
      pagesBox.className = 'pages-list';
      actionsBox = document.createElement('div');
      actionsBox.className = 'pages-actions';
      this.el.append(pagesBox);
      this.noteSlot = null;
      this.scroller = null;
    } else {
      // The laptop's three parts (C3, N1): the pictures scroll on their own,
      // a stable empty slot waits for the app's message line, and the buttons
      // that change the pages are pinned at the right-hand end, where the
      // length of a comic cannot push them off the screen.
      pagesBox = document.createElement('div');
      pagesBox.className = 'pages-scroll';
      this.noteSlot = document.createElement('div');
      this.noteSlot.className = 'pages-note-slot';
      this.noteSlot.setAttribute('aria-hidden', 'true');
      actionsBox = document.createElement('div');
      actionsBox.className = 'pages-pinned';
      this.el.append(pagesBox, this.noteSlot, actionsBox);
      this.scroller = pagesBox;
      pagesBox.addEventListener('scroll', () => { this.scrollLeft = pagesBox.scrollLeft; }, { passive: true });
    }
    comic.pages.forEach((page, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'page-thumb';
      b.dataset.pageId = page.id;
      b.setAttribute('aria-current', String(page.id === currentPageId));
      b.setAttribute('aria-label', `Page ${i + 1}`);
      const n = document.createElement('span');
      n.textContent = String(i + 1);
      b.append(n);
      b.addEventListener('click', () => {
        this.editor.setCurrentPage(page.id);
        // The child picked a page to look at, so the tray gets out of the way.
        this.closeTray();
      });
      pagesBox.append(b);
    });
    if (this.mobile) this.el.append(actionsBox);
    const action = (label, aria, onClick, disabled = false, name = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'page-action';
      b.textContent = label;
      if (aria) b.setAttribute('aria-label', aria);
      if (aria) b.title = aria;
      if (name) b.dataset.pageAction = name;
      b.disabled = disabled;
      b.addEventListener('click', () => {
        try {
          onClick();
        } catch (e) {
          this.tellProblem(e);
        }
      });
      actionsBox.append(b);
      return b;
    };
    // On a phone the words on the button are the button's name (a screen
    // reader reads "Move left"); the laptop shows "⬅️ Move" / "Move ➡️" and
    // keeps the spoken names it always had, which are also its tooltips (C3:
    // a child looking for the arrows should be able to read which way they go).
    const words = this.mobile;
    action(words ? '➕ New page' : '➕ Page', null, () => {
      const page = createPage('story', '1');
      this.editor.stack.execute(addPage(comic, page, at + 1));
      this.editor.setCurrentPage(page.id);
      // The child wants to see the new page, so the tray gets out of the way.
      this.closeTray();
    }, false, 'add').classList.add('page-add');
    action('📄 Copy page', words ? null : 'Copy this page', () => {
      const page = duplicatePage(this.editor.currentPage);
      this.editor.stack.execute(addPage(comic, page, at + 1));
      this.editor.setCurrentPage(page.id);
      this.closeTray();
    }, false, 'copy');
    action(words ? '⬅️ Move left' : '⬅️ Move', words ? null : 'Move this page left', () => {
      this.editor.stack.execute(movePage(comic, currentPageId, at - 1));
    }, at <= 0, 'left');
    action(words ? '➡️ Move right' : 'Move ➡️', words ? null : 'Move this page right', () => {
      this.editor.stack.execute(movePage(comic, currentPageId, at + 1));
    }, at >= comic.pages.length - 1, 'right');
    const deleteButton = action(words ? '🗑️ Delete page' : '', words ? null : 'Delete this page', () => this.confirmDelete(at), comic.pages.length <= 1, 'delete');
    if (!words) {
      // F5: the laptop button says which page it deletes; its spoken name and
      // tooltip stay "Delete this page" (the protected tests read that).
      // A narrower laptop-style window (a tablet) shows only the 🗑️, as before:
      // its strip has no room for the words (src/ui/f5-F5.css).
      const number = document.createElement('span');
      number.className = 'page-delete-number';
      number.textContent = String((at < 0 ? 0 : at) + 1);
      const words = document.createElement('span');
      words.className = 'page-delete-words';
      words.append(' Delete page ', number);
      deleteButton.append('🗑️', words);
    }
    if (words) {
      action('↩️ Undo', null, () => this.editor.stack.undo(), !this.editor.stack.canUndo, 'undo');
    }
    if (!this.mobile) {
      // A rebuild must not jump the pictures back to the first page: they go
      // back where the child left them, and only a page they moved to is
      // brought into view (C3).
      if (this.placeNote) this.placeNote(); // the buttons' width is known now
      pagesBox.scrollLeft = this.scrollLeft;
      if (currentPageId !== this.lastCurrent) this.scrollToCurrent();
      this.lastCurrent = currentPageId;
    }
  }

  /**
   * Slide the laptop strip so the current page's picture is on screen (C3).
   *
   * Only the pictures move: the pinned buttons are outside the scrolling row.
   * A child who has asked for less movement gets the jump, not the glide.
   */
  scrollToCurrent() {
    const scroller = this.scroller;
    if (!scroller) return;
    const thumb = scroller.querySelector('.page-thumb[aria-current="true"]');
    if (!thumb) return;
    const box = scroller.getBoundingClientRect();
    const mine = thumb.getBoundingClientRect();
    // A picture already whole on screen stays exactly where it is.
    if (mine.left >= box.left - 1 && mine.right <= box.right + 1) return;
    const gap = 8;
    const most = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    const wanted = mine.left < box.left
      ? scroller.scrollLeft + (mine.left - box.left) - gap
      : scroller.scrollLeft + (mine.right - box.right) + gap;
    const target = Math.min(most, Math.max(0, wanted));
    const smooth = !prefersLessMotion();
    if (typeof scroller.scrollTo === 'function') {
      scroller.scrollTo({ left: target, behavior: smooth ? 'smooth' : 'auto' });
    } else {
      scroller.scrollLeft = target;
    }
    this.scrollLeft = target;
  }

  /** Deleting a page needs a "yes" first (plan B3). */
  async confirmDelete(at) {
    const { comic } = this.editor;
    const page = comic.pages[at];
    if (!page) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'words-dialog';
    dialog.setAttribute('aria-label', 'Delete page');
    const form = document.createElement('form');
    form.method = 'dialog';
    const p = document.createElement('p');
    p.textContent = `Delete page ${at + 1}? You can get it back with ↩️ Undo.`;
    const buttons = document.createElement('div');
    buttons.className = 'dialog-buttons';
    const keep = document.createElement('button');
    keep.value = 'keep';
    keep.textContent = 'Keep it';
    const del = document.createElement('button');
    del.value = 'delete';
    del.className = 'primary';
    del.textContent = '🗑️ Delete page';
    buttons.append(keep, del);
    form.append(p, buttons);
    dialog.append(form);
    document.body.append(dialog);
    dialog.returnValue = 'keep';
    dialog.showModal();
    keep.focus();
    const answer = await new Promise((resolve) => dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true }));
    dialog.remove();
    if (answer !== 'delete' || !comic.pages.includes(page)) return;
    // Show a neighbour first, so the deleted page is not on screen.
    const next = comic.pages[at + 1] || comic.pages[at - 1];
    if (page.id === this.editor.currentPageId && next) this.editor.setCurrentPage(next.id);
    try {
      this.editor.stack.execute(removePage(comic, page.id));
      this.closeTray();
    } catch (e) {
      this.tellProblem(e);
    }
  }

  /**
   * Say that a page could not be added, moved or deleted. A refused change is
   * a real failure (the page limit, a locked comic), so the line stays until
   * the child presses ✖ instead of hiding after six seconds (review 20).
   * @param {unknown} error
   */
  tellProblem(error) {
    const text = error && typeof (/** @type {Error} */ (error).message) === 'string'
      ? /** @type {Error} */ (error).message
      : '';
    const message = text || 'That page could not be changed. Please try again.';
    this.el.dispatchEvent(new CustomEvent('app-message', {
      bubbles: true,
      detail: { message, sticky: true },
    }));
  }

  /** Draw another page's thumbnail off-screen, one at a time. */
  makeThumb(page) {
    if (page.id === this.editor.currentPageId || this.thumbs.has(page.id)) return;
    this.thumbs.set(page.id, '');
    this.queue = this.queue.then(async () => {
      try {
        const url = await renderPageImage(this.editor.comic, page, { width: 120, assets: this.editor.assets });
        if (this.thumbs.get(page.id) === '') {
          this.thumbs.set(page.id, url);
          this.render();
        }
      } catch (e) {
        console.error('Thumbnail failed:', e);
      }
    });
  }
}