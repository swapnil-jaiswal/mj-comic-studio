/**
 * C12 "🔊 Read to me": the words of a stop, and the switch that says them.
 *
 * The words are checked against a two-picture page of the sample shape (a Tall
 * page, layout "2", with a story block under the pictures), so the reading order
 * is the reader's real one: picture 1, picture 2, then the narration.
 *
 * The voice is checked against a fake speech engine: what it was told to say,
 * in which voice, and what it was told to cancel. No browser is needed, and no
 * sound is made.
 */
import { describe, expect, it } from 'vitest';
import { createComic, createPage } from '../src/format/comic.js';
import { effectivePanels } from '../src/packages/panels/effective.js';
import { PAGE_SIZES } from '../src/format/shapes.js';
import { createReadAloud, pageWords, stopWords } from '../src/packages/export/readAloud.js';

/** A local voice: the only kind that may be used. @param {string} lang @param {object} [more] */
const voice = (lang, more = {}) => ({ name: `${lang} voice`, lang, localService: true, ...more });

/** A voice that needs the network. It may never be chosen. @param {string} lang */
const remote = (lang) => ({ name: `${lang} remote`, lang, localService: false });

/** A stand-in speech engine that records what it was told. */
function fakeSynth(voices = []) {
  return {
    voices,
    spoken: [],
    cancels: 0,
    listeners: new Set(),
    getVoices() {
      return this.voices;
    },
    speak(utter) {
      this.spoken.push(utter);
    },
    cancel() {
      this.cancels += 1;
    },
    addEventListener(type, fn) {
      if (type === 'voiceschanged') this.listeners.add(fn);
    },
    removeEventListener(type, fn) {
      this.listeners.delete(fn);
    },
    /** A browser's voices arriving late. */
    voicesArrived() {
      for (const fn of [...this.listeners]) fn();
    },
  };
}

class FakeUtterance {
  constructor(text) {
    this.text = text;
  }
}

/** Two pictures on a Tall page, and a story block under them. */
function parkPage() {
  const comic = createComic('Read to me');
  const page = createPage('story', '2');
  comic.pages.push(page);
  const [first, second] = effectivePanels(comic, page);
  const box = (type, text, x, y, more = {}) => ({ type, text, x, y, w: 240, h: 90, rotation: 0, ...more });
  page.objects.push(
    // A caption over the first picture, then two bubbles side by side under it.
    box('caption', 'At the park', first.x + 20, first.y + 20),
    box('bubble', 'Look!', first.x + 20, first.y + 160),
    box('bubble', 'A map!', first.x + 620, first.y + 160),
    box('bubble', 'Wow!', second.x + 20, second.y + 20),
  );
  page.narration = 'Then they ran home.';
  // The second line is already in a bubble on the page: it is said once.
  page.dialogue = [{ speaker: 'JJ', text: 'Run!' }, { speaker: '', text: 'Wow!' }];
  return { comic, page };
}

/** Let the deferred first utterance be spoken. */
function tick() {
  return new Promise((resolve) => setTimeout(resolve, 1));
}

/** Say every piece: the engine's utterances end, one after another. */
async function sayEverything(synth) {
  await tick();
  for (let at = 0; at < synth.spoken.length && at < 200; at += 1) {
    const utter = synth.spoken[at];
    if (typeof utter.onend === 'function') utter.onend();
  }
  return synth.spoken.map((utter) => utter.text);
}

describe('stopWords', () => {
  it('reads one picture: its caption first, then a row of bubbles left to right', () => {
    const { comic, page } = parkPage();
    expect(stopWords(comic, page, 0)).toBe('At the park. Look! A map!');
  });

  it('reads the second picture on its own, never the first one again', () => {
    const { comic, page } = parkPage();
    expect(stopWords(comic, page, 1)).toBe('Wow!');
  });

  it('says the narration and the dialogue under the page, once each', () => {
    const { comic, page } = parkPage();
    expect(stopWords(comic, page, 2)).toBe('Then they ran home. JJ: Run!');
  });

  it('says the title bar\'s own words', () => {
    const comic = createComic('Title');
    const page = createPage('story', '1');
    page.titleBar = { text: '🐶 The Map 🗺️', color: '#ffdd00' };
    comic.pages.push(page);
    expect(stopWords(comic, page, 0)).toBe('The Map');
  });

  it('reads no emoji out', () => {
    const { comic, page } = parkPage();
    page.objects[3].text = '🐶 Wow! 🐾 👨‍👩‍👧';
    expect(stopWords(comic, page, 1)).toBe('Wow!');
  });

  it('says an emoji between two words as a comma, never as a picture', () => {
    const { comic, page } = parkPage();
    page.dialogue = [];
    page.narration = 'What happened: ✔ found a map  ✔ made a plan';
    expect(stopWords(comic, page, 2)).toBe('What happened: found a map, made a plan');
  });

  it('says nothing for a stop with nothing in it, and for a stop there is not', () => {
    const { comic, page } = parkPage();
    page.objects = page.objects.filter((object) => object.text !== 'Look!');
    expect(stopWords(comic, page, 0)).toBe('At the park. A map!');
    expect(stopWords(comic, page, 9)).toBe('');
    expect(stopWords(comic, page, -1)).toBe('');
    expect(stopWords(comic, null, 0)).toBe('');
    expect(stopWords(comic, page, 0.5)).toBe('');
  });

  it('adds no words of its own to an empty page', () => {
    const comic = createComic('Empty');
    const page = createPage('story', '1');
    comic.pages.push(page);
    expect(stopWords(comic, page, 0)).toBe('');
    expect(pageWords(comic, page)).toBe('');
  });

  it('never changes the comic it reads', () => {
    const { comic, page } = parkPage();
    const before = JSON.stringify(comic);
    stopWords(comic, page, 0);
    pageWords(comic, page);
    expect(JSON.stringify(comic)).toBe(before);
  });
});

describe('pageWords', () => {
  it('says the whole page in stop order, from the first picture to the story', () => {
    const { comic, page } = parkPage();
    expect(pageWords(comic, page)).toBe(
      'At the park. Look! A map! Wow! Then they ran home. JJ: Run!',
    );
  });

  it('starts with the title bar when the page has one', () => {
    const comic = createComic('Title');
    const page = createPage('story', '2');
    page.titleBar = { text: 'The Map', color: '#ffdd00' };
    comic.pages.push(page);
    const [first] = effectivePanels(comic, page);
    page.objects.push({ type: 'bubble', text: 'Hello!', x: first.x + 20, y: first.y + 20, w: 200, h: 80 });
    expect(pageWords(comic, page)).toBe('The Map. Hello!');
  });
});

describe('createReadAloud', () => {
  it('offers nothing on a browser with no speech at all', () => {
    const read = createReadAloud({ synth: null, Utterance: null });
    expect(read.available()).toBe(false);
    expect(read.toggle()).toBe(false);
    expect(read.on()).toBe(false);
    expect(read.say('Hello!')).toBe(false);
  });

  it('offers nothing when every voice needs the network', () => {
    const synth = fakeSynth([remote('en-GB'), remote('en-IN')]);
    const read = createReadAloud({ synth, Utterance: FakeUtterance });
    expect(read.available()).toBe(false);
    expect(read.toggle()).toBe(false);
    expect(read.say('Hello!')).toBe(false);
    expect(synth.spoken).toEqual([]);
  });

  it('turns on where a local voice exists, and says nothing until then', async () => {
    const synth = fakeSynth([voice('en-GB')]);
    const read = createReadAloud({ synth, Utterance: FakeUtterance });
    expect(read.available()).toBe(true);
    expect(read.on()).toBe(false);
    // Nothing is said while the switch is off.
    expect(read.say('Hello!')).toBe(false);
    await tick();
    expect(synth.spoken).toEqual([]);

    expect(read.toggle()).toBe(true);
    expect(read.on()).toBe(true);
    expect(read.say('Hello!')).toBe(true);
    await tick();
    expect(synth.spoken.map((utter) => utter.text)).toEqual(['Hello!']);
    expect(synth.spoken[0].voice).toBe(synth.voices[0]);
  });

  it('changes the voice only when the child turns it, and stops on the way off', async () => {
    const synth = fakeSynth([voice('en-GB')]);
    const read = createReadAloud({ synth, Utterance: FakeUtterance });
    read.toggle();
    read.say('Hello!');
    await tick();
    expect(read.toggle()).toBe(false);
    // Off means silent, at once.
    expect(read.say('Again!')).toBe(false);
    expect(synth.cancels).toBeGreaterThan(0);
    await tick();
    expect(synth.spoken.map((utter) => utter.text)).toEqual(['Hello!']);
  });

  it('drops what is being said before it says the next thing', async () => {
    const synth = fakeSynth([voice('en-GB')]);
    const read = createReadAloud({ synth, Utterance: FakeUtterance });
    read.toggle();
    read.say('First.');
    await tick();
    read.say('Second.');
    await tick();
    expect(synth.cancels).toBe(2);
    expect(synth.spoken.map((utter) => utter.text)).toEqual(['First.', 'Second.']);
  });

  it('prefers British English, then Indian English, then any English, never a remote voice', async () => {
    const cases = [
      { list: [remote('en-GB'), voice('fr-FR'), voice('en-US')], want: 'en-US' },
      { list: [voice('en-US'), voice('en-IN')], want: 'en-IN' },
      { list: [voice('en-US'), voice('en-GB')], want: 'en-GB' },
      { list: [voice('fr-FR'), voice('de-DE')], want: 'fr-FR' },
    ];
    for (const one of cases) {
      const synth = fakeSynth(one.list);
      const read = createReadAloud({ synth, Utterance: FakeUtterance });
      read.toggle();
      read.say('Hello!');
      await tick();
      expect(synth.spoken[0].voice.lang, one.want).toBe(one.want);
      // A voice that would leave the device is never the one chosen.
      expect(synth.spoken[0].voice.localService).toBe(true);
    }
  });

  it('never says a piece without a voice of this device, whatever the list does part-way', async () => {
    const long = 'One two three four five six seven eight nine ten. '.repeat(12);
    for (const left of [[remote('en-US'), voice('en-GB')], [remote('en-US')]]) {
      const synth = fakeSynth([voice('en-GB')]);
      const read = createReadAloud({ synth, Utterance: FakeUtterance });
      read.toggle();
      read.say(long);
      await tick();
      expect(synth.spoken.length).toBeGreaterThan(0);
      const before = synth.spoken.length;
      synth.voices.splice(0, synth.voices.length, ...left);
      synth.voicesArrived();
      const last = synth.spoken[synth.spoken.length - 1];
      if (last.onend) last.onend();
      await tick();
      for (const utter of synth.spoken) expect(utter.voice && utter.voice.localService).toBe(true);
      expect(read.on()).toBe(left.length > 1);
      if (left.length === 1) expect(synth.spoken.length).toBe(before);
      else expect(synth.spoken.length).toBeGreaterThan(before);
      read.destroy();
    }
  });

  it('goes off when the last voice leaves between two pages, and stays off when it comes back', async () => {
    const local = voice({ name: 'Here', lang: 'en-GB' });
    const synth = fakeSynth([local]);
    const read = createReadAloud({ synth, Utterance: FakeUtterance });
    read.toggle();
    expect(read.on()).toBe(true);
    synth.voices.splice(0, 1);
    synth.voicesArrived();
    expect(read.on()).toBe(false);
    synth.voices.push(local);
    synth.voicesArrived();
    read.say(['Hello']);
    await tick();
    expect(synth.spoken.length).toBe(0);
    read.destroy();
  });

  it('waits for voices that arrive late, and tells the reader when they do', () => {
    const synth = fakeSynth([]);
    const told = [];
    const read = createReadAloud({
      synth,
      Utterance: FakeUtterance,
      onChange: (state) => told.push(state),
    });
    expect(read.available()).toBe(false);
    expect(read.toggle()).toBe(false);
    expect(told).toEqual([{ on: false, available: false }]);

    synth.voices.push(voice('en-GB'));
    synth.voicesArrived();
    expect(read.available()).toBe(true);
    expect(told[told.length - 1]).toEqual({ on: false, available: true });
    // The answers above are the only ones the reader was told about: the switch
    // never turned on by itself.
    expect(read.on()).toBe(false);
    expect(read.toggle()).toBe(true);
  });

  it('splits a long page into short utterances, in order, so no voice cuts it off', async () => {
    const sentence = 'Then the dog ran all the way down the hill to the river and jumped in.';
    const comic = createComic('Long');
    const page = createPage('story', '1');
    comic.pages.push(page);
    const [first] = effectivePanels(comic, page);
    page.objects.push({
      type: 'bubble', text: sentence.repeat(8), x: first.x + 20, y: first.y + 20, w: 600, h: 400,
    });
    const words = pageWords(comic, page);
    expect(words.length).toBeGreaterThan(500);

    const synth = fakeSynth([voice('en-GB')]);
    const read = createReadAloud({ synth, Utterance: FakeUtterance });
    read.toggle();
    read.say(words);
    const said = await sayEverything(synth);
    expect(said.length).toBeGreaterThan(1);
    for (const piece of said) expect(piece.length).toBeLessThanOrEqual(180);
    expect(said.join(' ')).toBe(words);
  });

  it('carries on after a voice fails, quietly', async () => {
    const synth = fakeSynth([voice('en-GB')]);
    const read = createReadAloud({ synth, Utterance: FakeUtterance });
    read.toggle();
    read.say('One. Two. Three.');
    await tick();
    expect(synth.spoken[0].text).toBe('One. Two. Three.');
    // The engine refuses this one; the reading never throws at the reader.
    expect(() => synth.spoken[0].onerror()).not.toThrow();
    expect(read.on()).toBe(true);
  });

  it('says nothing more after stop(), and nothing after destroy()', async () => {
    const synth = fakeSynth([voice('en-GB')]);
    const told = [];
    const read = createReadAloud({ synth, Utterance: FakeUtterance, onChange: (state) => told.push(state) });
    read.toggle();
    read.say('One. Two.');
    await tick();
    read.stop();
    expect(synth.cancels).toBe(2);
    // A late "end" from the cancelled utterance says nothing more.
    synth.spoken[0].onend();
    await tick();
    expect(synth.spoken.length).toBe(1);

    read.destroy();
    expect(read.say('Nope.')).toBe(false);
    expect(read.toggle()).toBe(false);
    expect(synth.listeners.size).toBe(0);
    const before = told.length;
    synth.voicesArrived();
    expect(told.length).toBe(before);
  });

  it('takes a browser\'s own handler for late voices, not just a listener', () => {
    const synth = fakeSynth([]);
    delete synth.addEventListener;
    delete synth.removeEventListener;
    const told = [];
    const read = createReadAloud({ synth, Utterance: FakeUtterance, onChange: (state) => told.push(state) });
    expect(typeof synth.onvoiceschanged).toBe('function');
    synth.voices.push(voice('en-GB'));
    synth.onvoiceschanged();
    expect(read.available()).toBe(true);
    read.destroy();
    expect(synth.onvoiceschanged).toBe(null);
  });

  it('works on a page whose shape this version does not know', () => {
    const comic = createComic('Odd');
    const page = createPage('story', 'not-a-layout');
    comic.pages.push(page);
    page.objects.push({ type: 'bubble', text: 'Hi!', x: 100, y: 100, w: 200, h: 80 });
    expect(pageWords(comic, page)).toBe('Hi!');
    expect(PAGE_SIZES.tall.width).toBeGreaterThan(0);
  });
});
