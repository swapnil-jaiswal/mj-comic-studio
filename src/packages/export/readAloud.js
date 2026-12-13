/**
 * "🔊 Read to me" (plan round 4, C12): the reader says the comic's own words
 * aloud, with the browser's voices and nothing else.
 *
 * Two halves, and both are pure enough to be tested without a screen:
 *
 * - stopWords() and pageWords() say what is written where. The reading stops
 *   come from publish/panelOrder.js — the title bar, then one picture at a
 *   time, then the story block — and an object is put in the stop the reader
 *   shows it in by stopOf(), the same pairing the panel covers and the moving
 *   layers use. Inside one picture the words are read top to bottom, then left
 *   to right, which is the order a child reads a row of bubbles.
 *
 * - createReadAloud() speaks those words with `speechSynthesis`. Only voices
 *   with `localService === true` are ever used: a network voice would send the
 *   child's own words to somebody's server, and reading a comic aloud is not a
 *   reason to do that.
 *
 * Nothing here touches the comic, the page or the reader's screen: the comic is
 * copied before it is asked (readingStops() writes its coverage flag on the page
 * it is given), and the reader adds the button and calls say() itself.
 */

import { readingOrder, readingStops } from '../publish/panelOrder.js';
import { revealPlan, stopOf } from './motion/reveal.js';

/**
 * Longest text handed to a single utterance. Chrome drops the rest of anything
 * much longer (its voices stop after roughly ten to fifteen seconds of speech),
 * so a stop is said as a queue of short pieces instead of one long one.
 */
const MAX_UTTERANCE_CHARS = 180;

/**
 * Every run of glyphs a voice would not read as a word: a picture emoji, a flag,
 * a skin tone, the invisible joiners around them and a keycap's box. A child
 * who typed "🐶 Woof!" hears "Woof!", never the name of a dog emoji.
 */
// eslint-disable-next-line no-misleading-character-class -- the joiners are meant to be stripped on their own.
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{FE0F}\u{200D}\u{20E3}]/gu;

/** The object types whose word box is read out, as the Word script lists them. */
const SPOKEN_TYPES = new Set(['bubble', 'caption', 'sfx']);

/** A name typed before a bubble's colon is a speaker, not a sentence ("JJ: Run!"). */
const SPEAKER_COLON = 24;

/** Does this piece of words already end in something a pause belongs after? */
const ENDS_A_PIECE = /[.!?…:;,]["'”’)]*$/;

/**
 * Words as a voice should hear them: the child's own text with the line breaks
 * flattened and the pictures taken out. Anything that is not a string is
 * nothing to say.
 *
 * An emoji between two words is a separator the child drew ("found a map ✔ made
 * a plan"), so it is said as a comma, never as the name of a picture; one at the
 * edge of the words simply goes.
 * @param {unknown} value
 * @returns {string}
 */
function plain(value) {
  if (typeof value !== 'string') return '';
  const letter = /[\p{L}\p{N}]/u;
  return value
    .replace(EMOJI, (pictures, at, whole) => {
      const before = whole.slice(0, at).trimEnd().slice(-1);
      const after = whole.slice(at + pictures.length).trimStart().slice(0, 1);
      return letter.test(before) && letter.test(after) ? ', ' : ' ';
    })
    .replace(/\r\n?/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim();
}

/**
 * The words of several places as one thing to say, in the order they are on the
 * page. A piece that already ends in punctuation keeps it; one that does not
 * gets a full stop, so "The map" and "Look out!" are not run together.
 * @param {string[]} pieces
 * @returns {string}
 */
function joinPieces(pieces) {
  let said = '';
  for (const piece of pieces) {
    if (!piece) continue;
    if (!said) {
      said = piece;
      continue;
    }
    said += ENDS_A_PIECE.test(said) ? ` ${piece}` : `. ${piece}`;
  }
  return said;
}

/**
 * The stops of one page, in the reader's order.
 *
 * The page is copied before it is asked, because readingStops() writes its
 * `uncovered` flag on the page it is given and reading a comic never changes it.
 * @param {object} comic
 * @param {object} page
 * @returns {{ x: number, y: number, w: number, h: number, kind: 'title'|'panel'|'story' }[]}
 */
function stopsOfPage(comic, page) {
  if (!page || typeof page !== 'object') return [];
  // effectivePanels() and readingStops() both want a real object, never a string.
  const copy = { ...page };
  return readingStops(comic, copy) || [];
}

/**
 * Every word box on a page, with the words it says.
 * @param {object} page
 * @returns {{ object: object, text: string }[]}
 */
function spokenBoxes(page) {
  const objects = Array.isArray(page && page.objects) ? page.objects : [];
  /** @type {{ object: object, text: string }[]} */
  const boxes = [];
  for (const object of objects) {
    if (!object || typeof object !== 'object') continue;
    if (!SPOKEN_TYPES.has(object.type)) continue;
    const text = plain(object.text);
    if (!text) continue;
    boxes.push({ object, text });
  }
  return boxes;
}

/**
 * The words said inside one picture, top to bottom and then left to right.
 *
 * readingOrder() is asked about the boxes themselves, so a row of two bubbles
 * reads left to right and a bubble a little higher in the same row is not read
 * first: the row maths is the page's own, not a second guess at reading order.
 * @param {object} comic
 * @param {object} page
 * @param {number} index the stop to read
 * @param {{ x: number, y: number, w: number, h: number }[]} plan the plan revealPlan() made
 * @returns {string[]}
 */
function panelPieces(comic, page, index, plan) {
  const here = spokenBoxes(page).filter((box) => stopOf(comic, page, box.object, plan) === index);
  if (!here.length) return [];
  const boxes = here.map((box) => ({
    x: Number(box.object.x) || 0,
    y: Number(box.object.y) || 0,
    w: Number(box.object.w) || 0,
    h: Number(box.object.h) || 0,
  }));
  return readingOrder(boxes).map((at) => here[at].text);
}

/**
 * The words of a story line as a voice should hear them: its speaker's name
 * first, as the story block draws it ("JJ: Run!").
 * @param {string} text
 * @param {string} speaker
 * @returns {string}
 */
function storyLine(text, speaker) {
  return speaker ? `${speaker}: ${text}` : text;
}

/**
 * The words after a speaker's colon, for asking "does a bubble already say
 * this line?" without reading it twice.
 * @param {string} text
 * @returns {string}
 */
function withoutSpeaker(text) {
  const at = text.indexOf(':');
  if (at < 1 || at > SPEAKER_COLON) return text;
  return plain(text.slice(at + 1)) || text;
}

/**
 * The words of the story block — the narration paragraph and the dialogue lines
 * under it — leaving out a line that a bubble on the page already says.
 *
 * A page may carry its words twice (the sample comic's story page has both a
 * `dialogue` line and a bubble holding it). The bubble is what the child sees,
 * so it is said where it stands and the line under the page is not said again.
 * @param {object} page
 * @returns {string[]}
 */
function storyPieces(page) {
  const saidByBubbles = new Set();
  for (const box of spokenBoxes(page)) {
    saidByBubbles.add(box.text.toLowerCase());
    saidByBubbles.add(withoutSpeaker(box.text).toLowerCase());
  }
  /** @type {string[]} */
  const pieces = [];
  const narration = plain(page && page.narration);
  if (narration) pieces.push(narration);
  const lines = Array.isArray(page && page.dialogue) ? page.dialogue : [];
  for (const line of lines) {
    if (!line || typeof line !== 'object') continue;
    const text = plain(line.text);
    if (!text) continue;
    const whole = storyLine(text, plain(line.speaker));
    if (saidByBubbles.has(whole.toLowerCase())) continue;
    if (saidByBubbles.has(withoutSpeaker(whole).toLowerCase())) continue;
    pieces.push(whole);
  }
  return pieces;
}

/**
 * The plan revealPlan() makes for a page, or one whole picture when the page's
 * layout is a shape this version cannot draw. panelOrder.js reads such a page as
 * a single picture, and so does this: the words are still the words.
 * @param {object} comic
 * @param {object} page
 * @returns {{ whole: boolean, rects: { x: number, y: number, w: number, h: number }[] }}
 */
function planOf(comic, page) {
  try {
    return revealPlan(comic, page);
  } catch {
    return { whole: true, rects: [] };
  }
}

/**
 * The words of one stop of one page, ready to be said.
 * @param {object} comic
 * @param {object} page
 * @param {object[]} stops the page's stops, as stopsOfPage() returns them
 * @param {number} at
 * @returns {string}
 */
function wordsAt(comic, page, stops, at) {
  const stop = stops[at];
  if (!stop) return '';
  if (stop.kind === 'title') return plain(page.titleBar && page.titleBar.text);
  if (stop.kind === 'story') return joinPieces(storyPieces(page));
  return joinPieces(panelPieces(comic, page, at, planOf(comic, page)));
}

/**
 * The words of one reading stop of a page, in reading order, as plain text, or
 * an empty string when there is nothing to say there.
 *
 * The title bar says its own words; a picture says the words drawn in it; the
 * last stop says the narration and the dialogue under the page.
 * @param {object} comic
 * @param {object} page
 * @param {number} stopIndex
 * @returns {string}
 */
export function stopWords(comic, page, stopIndex) {
  const at = Number(stopIndex);
  if (!Number.isInteger(at) || at < 0 || !page || typeof page !== 'object') return '';
  return wordsAt(comic, page, stopsOfPage(comic, page), at);
}

/**
 * The words of a whole page, in the order its stops are read — what "Whole
 * page" says out loud in one go.
 * @param {object} comic
 * @param {object} page
 * @returns {string}
 */
export function pageWords(comic, page) {
  if (!page || typeof page !== 'object') return '';
  const stops = stopsOfPage(comic, page);
  /** @type {string[]} */
  const pieces = [];
  for (let at = 0; at < stops.length; at++) {
    const words = wordsAt(comic, page, stops, at);
    if (words) pieces.push(words);
  }
  return joinPieces(pieces);
}

/**
 * Cut words into the pieces one utterance each may hold: whole sentences where
 * they fit, and a long sentence at its commas and then its spaces, so no piece
 * is longer than a voice will finish. Chrome stops part-way through a long
 * utterance; short ones are said to the end.
 * @param {string} text
 * @returns {string[]}
 */
function speechPieces(text) {
  const words = plain(text);
  if (!words) return [];
  /** @type {string[]} */
  const pieces = [];
  let piece = '';
  /** @param {string} next @returns {void} */
  const add = (next) => {
    const candidate = piece ? `${piece} ${next}` : next;
    if (candidate.length <= MAX_UTTERANCE_CHARS) {
      piece = candidate;
      return;
    }
    if (piece) pieces.push(piece);
    piece = next;
  };
  for (const sentence of words.split(/(?<=[.!?…])\s+/u)) {
    if (sentence.length <= MAX_UTTERANCE_CHARS) {
      add(sentence);
      continue;
    }
    // A sentence too long for one utterance: its clauses, then its words.
    for (const clause of sentence.split(/(?<=[,;:])\s+/u)) {
      if (clause.length <= MAX_UTTERANCE_CHARS) {
        add(clause);
        continue;
      }
      for (const word of clause.split(/\s+/)) add(word);
    }
  }
  if (piece) pieces.push(piece);
  return pieces;
}

/**
 * The browser's speech engine, or a stand-in for a browser without one.
 *
 * A child's machine may have no voices at all (a Linux laptop without speech
 * packages, an iPhone with speech turned off). Everything here answers "nothing
 * to say" rather than throwing into the reader.
 * @param {{ synth?: object, Utterance?: Function }} opts
 * @returns {{ synth: object | null, Utterance: Function | null }}
 */
function engineOf(opts) {
  const win = typeof window === 'undefined' ? null : window;
  const synth = opts.synth !== undefined ? opts.synth : (win && win.speechSynthesis) || null;
  const Utterance = opts.Utterance !== undefined
    ? opts.Utterance
    : (win && win.SpeechSynthesisUtterance) || null;
  return {
    synth: synth && typeof synth === 'object' ? synth : null,
    Utterance: typeof Utterance === 'function' ? Utterance : null,
  };
}

/**
 * The voices a child may be read to by: the ones on this device.
 *
 * `localService` is the browser's own answer to "does this voice need the
 * network?" A voice that does would send the child's words to a server, so a
 * voice without `localService === true` is never chosen, whatever else it offers.
 * @param {object | null} synth
 * @returns {object[]}
 */
function localVoices(synth) {
  if (!synth || typeof synth.getVoices !== 'function') return [];
  let list;
  try {
    list = synth.getVoices();
  } catch {
    // A browser whose voices cannot be listed has no voice to offer.
    return [];
  }
  if (!Array.isArray(list)) return [];
  return list.filter((voice) => voice && voice.localService === true);
}

/**
 * The voice to read with: British English, then Indian English, then any
 * English, then whatever local voice there is.
 * @param {object[]} voices
 * @returns {object | null}
 */
function chooseVoice(voices) {
  if (!voices.length) return null;
  /** @param {string} want @returns {object | null} */
  const find = (want) => {
    for (const voice of voices) {
      const lang = String((voice && voice.lang) || '').toLowerCase().replace(/_/g, '-');
      if (lang.startsWith(want)) return voice;
    }
    return null;
  };
  return find('en-gb') || find('en-in') || find('en') || voices[0] || null;
}

/**
 * The reader's voice: on and off, and the words it says.
 *
 * Nothing is ever said until the child turns it on, and nothing is said at all
 * on a device with no local voice: available() is false there, and the reader
 * hides its button rather than offering a button that does nothing.
 *
 * `onChange` is told when the switch turns over and when voices arrive late
 * (a browser lists its voices a moment after the page opens). It is handed
 * `{ on, available }`, and is only called when one of those two changed.
 *
 * @param {{
 *   synth?: object,
 *   Utterance?: Function,
 *   onChange?: (state: { on: boolean, available: boolean }) => void,
 * }} [opts]
 * @returns {{
 *   available(): boolean,
 *   on(): boolean,
 *   toggle(): boolean,
 *   say(text: string): boolean,
 *   stop(): void,
 *   destroy(): void,
 * }} the reader's switch and voice
 */
export function createReadAloud(opts = {}) {
  const { synth, Utterance } = engineOf(opts);
  const onChange = typeof opts.onChange === 'function' ? opts.onChange : null;
  /** The child's switch. Off until the reader turns it on. */
  let on = false;
  /** Nothing is said, and nothing more is set up, after this. */
  let destroyed = false;
  /** Which saying is the current one: a cancel makes every older queue stop. */
  let generation = 0;
  /** The pieces still to say, and where in them the voice is. */
  let queue = [];
  let spoken = 0;
  /** The voice for the queue being said, chosen once it starts. */
  let speaking = null;
  /** The timer that lets a cancelled utterance finish before the next one starts. */
  let timer = 0;
  /** The last answer given to onChange, so it is only called when something changed. */
  let told = null;
  /** The voices found last; asked for again before every piece (speakNext). */
  let known = null;

  /** Every local voice, asked for again while there are none (voices arrive late). */
  function voices() {
    if (known && known.length) return known;
    const found = localVoices(synth);
    if (found.length) known = found;
    return found;
  }

  /** Can this browser say anything at all, in a voice that stays on the device? */
  function available() {
    if (!synth || !Utterance) return false;
    return voices().length > 0;
  }

  /** Tell the reader, but only when its answer really changed. */
  function notify() {
    const state = { on, available: available() };
    if (told && told.on === state.on && told.available === state.available) return;
    told = state;
    if (!onChange) return;
    try {
      onChange({ ...state });
    } catch {
      // The reader's own button is not allowed to break the voice.
    }
  }

  /** Stop everything, now. */
  function stop() {
    generation += 1;
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    queue = [];
    spoken = 0;
    if (!synth || typeof synth.cancel !== 'function') return;
    try {
      synth.cancel();
    } catch {
      // A browser that cannot cancel has nothing speaking either.
    }
  }

  /**
   * Say one piece, then ask for the next. An error is not the child's business:
   * the piece is skipped quietly and the reading carries on.
   * @param {number} mine the saying this piece belongs to
   */
  function speakNext(mine) {
    timer = 0;
    if (destroyed || !on || mine !== generation) return;
    if (spoken >= queue.length) return;
    // The voice is looked up again for every piece: the browser's list can
    // change part-way, and words said with no voice set go to its default one,
    // which may be a server's. No voice on the device means nothing is said.
    known = null;
    speaking = chooseVoice(voices());
    if (!speaking) {
      stop();
      // Off, not waiting: it never starts again without the child's press.
      on = false;
      notify();
      return;
    }
    const text = queue[spoken];
    spoken += 1;
    let utter;
    try {
      utter = new Utterance(text);
    } catch {
      return;
    }
    try {
      if (speaking.lang) utter.lang = speaking.lang;
      utter.voice = speaking;
      utter.onend = () => speakNext(mine);
      utter.onerror = () => speakNext(mine);
      synth.speak(utter);
    } catch {
      speakNext(mine);
    }
  }

  /** Start saying the queue from its first piece. @param {number} mine */
  function start(mine) {
    // The cancelled utterance is still finishing in some browsers; one task
    // later the engine is free, and the first piece is not lost.
    timer = setTimeout(() => speakNext(mine), 0);
  }

  /** A late voiceschanged: the voice may now exist, and the reader's button may show. */
  function onVoices() {
    known = null;
    speaking = null;
    // The last voice on the device went: off, so that one coming back never
    // starts the reading without the child's press.
    if (on && !available()) {
      stop();
      on = false;
    }
    notify();
  }

  // A browser lists its voices a moment after the page opens, and says so.
  let unhook = () => {};
  if (synth && typeof synth.addEventListener === 'function') {
    synth.addEventListener('voiceschanged', onVoices);
    unhook = () => {
      try {
        synth.removeEventListener('voiceschanged', onVoices);
      } catch {
        // Nothing to unhook from.
      }
    };
  } else if (synth) {
    const before = synth.onvoiceschanged;
    try {
      synth.onvoiceschanged = onVoices;
    } catch {
      // A frozen engine keeps its own handler.
    }
    unhook = () => {
      try {
        if (synth.onvoiceschanged !== onVoices) return;
        synth.onvoiceschanged = before || null;
      } catch {
        // Nothing to unhook from.
      }
    };
  }

  return {
    /** Is there a voice on this device that never leaves it? */
    available,

    /** Is the reading switched on? */
    on() {
      return on;
    },

    /**
     * Turn the reading on or off, and say whether it is on now. A device with no
     * local voice cannot be turned on: there would be nothing to hear.
     * @returns {boolean}
     */
    toggle() {
      if (destroyed) return false;
      if (!on && !available()) {
        notify();
        return false;
      }
      on = !on;
      // Turning it off stops the words at once; turning it on says nothing yet,
      // because the reader says the stop on screen itself (it knows which).
      if (!on) stop();
      notify();
      return on;
    },

    /**
     * Say these words. Anything already being said is dropped first, and
     * nothing is said while the reading is switched off.
     * @param {string} text
     * @returns {boolean} did anything start?
     */
    say(text) {
      if (destroyed || !on) return false;
      const pieces = speechPieces(text);
      stop();
      if (!pieces.length) return false;
      if (!available()) {
        notify();
        return false;
      }
      speaking = chooseVoice(voices());
      queue = pieces;
      spoken = 0;
      start(generation);
      return true;
    },

    /** Stop saying anything, and forget what was queued. */
    stop,

    /** Take the switch and the engine's listener away. Nothing is said again. */
    destroy() {
      if (destroyed) return;
      stop();
      destroyed = true;
      on = false;
      unhook();
      queue = [];
      speaking = null;
    },
  };
}
