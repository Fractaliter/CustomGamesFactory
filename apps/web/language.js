// The site in English. Pages are written in Polish, and this script swaps the texts as they appear, with language-en.js as the dictionary.
// A text that is not there stays Polish. Texts of players keep translate="no". docs/jezyk-strony.md
(function () {
  const STORE = "cgf.language";
  const ATTRIBUTES = ["placeholder", "aria-label", "title", "alt"];
  // The panel is only for the admin. The terms are binding in Polish, and legal.js marks them.
  const POLISH_PAGES = /^\/admin(\/|$)/;
  const SENTENCE = /(?<=[.!?…]) (?=[\p{Lu}\d„“{])/u;
  // A pattern with less fixed text than this does not reach over the end of a sentence.
  const SHORT = 12;

  // Makes translate(text) from pairs like { "Masz {}.": "You have {1}." }.
  function translator(words) {
    const exact = new Map();
    const patterns = [];
    const pairs = Object.entries(words);
    // The page may show one sentence of a longer text, or join it with another.
    pairs.slice().forEach(([from, to]) => {
      const [ours, theirs] = [from.split(SENTENCE), to.split(SENTENCE)];
      if (ours.length < 2 || ours.length !== theirs.length || from.includes("{}")) return;
      ours.forEach((one, index) => { if (!Object.hasOwn(words, one)) pairs.push([one, theirs[index]]); });
    });
    pairs.forEach(([from, to]) => {
      if (!from.includes("{}")) return exact.set(from, to);
      const parts = from.split("{}");
      const body = parts.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("([\\s\\S]+?)");
      patterns.push({ test: new RegExp("^" + body + "$"), to, size: parts.join("").length, facts: from.includes(" · ") });
    });
    // The more fixed text, the surer the match.
    patterns.sort((a, b) => b.size - a.size);
    const known = new Map();

    // Null when there is nothing to change.
    function find(text) {
      if (exact.has(text)) return exact.get(text);
      const facts = text.split(" · ");
      // A sentence with this sign inside is one text. Other texts are lists of facts.
      const isWhole = (one) => patterns.some(({ test, facts: whole }) => whole && test.test(one));
      const sentences = text.split(SENTENCE);
      if (facts.length > 1 && !isWhole(text)) return sentences.some(isWhole) ? joined(sentences, " ", false) : joined(facts, " · ", false);
      const whole = sentences.length > 1 ? joined(sentences, " ", true) : null;
      if (whole) return whole;
      for (const { test, to, size } of patterns) {
        const match = text.match(test);
        if (match && (size >= SHORT || !match.slice(1).some((hole) => SENTENCE.test(hole)))) return fill(to, match);
      }
      return sentences.length > 1 ? joined(sentences, " ", false) : null;
    }

    function fill(to, match) {
      return to.replace(/\{(\d)\}/g, (_, index) => part(match[index]));
    }

    function joined(list, mark, all) {
      const done = list.map(find);
      if (all ? done.includes(null) : done.every((one) => one === null)) return null;
      return done.map((one, index) => one ?? part(list[index])).join(mark);
    }

    function part(text) {
      return find(text) ?? (/^\d+,\d+$/.test(text) ? text.replace(",", ".") : text);
    }

    return function translate(text) {
      const [, before, core, after] = String(text).match(/^(\s*)([\s\S]*?)(\s*)$/);
      if (!/\p{L}/u.test(core)) return before + part(core) + after;
      if (!known.has(core)) {
        if (known.size > 5000) known.clear();
        known.set(core, find(core));
      }
      const found = known.get(core);
      return found === null ? text : before + found + after;
    };
  }

  if (typeof module !== "undefined") {
    module.exports = { translator };
    return;
  }

  function chosen() {
    try {
      const saved = localStorage.getItem(STORE);
      if (saved === "pl" || saved === "en") return saved;
    } catch {
      // Without the memory of the browser its own language decides.
    }
    return (navigator.languages || [navigator.language || "pl"]).some((name) => /^pl\b/i.test(name)) ? "pl" : "en";
  }

  const choice = chosen();
  const now = POLISH_PAGES.test(window.location.pathname) ? "pl" : choice;
  const translate = now === "en" ? translator(window.CGF_WORDS_EN) : (text) => text;
  window.CGFLanguage = { now, choice, translate };

  // The names of languages stay as they are, each in its own.
  function button() {
    const other = choice === "en" ? "pl" : "en";
    const node = document.createElement("button");
    node.type = "button";
    node.className = "language";
    node.lang = other;
    node.translate = false;
    node.textContent = other === "en" ? "English" : "Polski";
    node.addEventListener("click", () => {
      try {
        localStorage.setItem(STORE, other);
      } catch {
        return;
      }
      window.location.reload();
    });
    document.querySelector(".top").append(node);
  }
  button();

  if (now !== "en") return;
  document.documentElement.lang = "en";
  const ask = window.confirm.bind(window);
  window.confirm = (text) => ask(translate(text));

  const closed = (node) => !node || Boolean(node.closest('[translate="no"], script, style, textarea, code'));
  function text(node) {
    if (closed(node.parentElement)) return;
    const next = translate(node.data);
    if (next !== node.data) node.data = next;
  }
  function attribute(node, name) {
    const old = node.getAttribute(name);
    if (!old || node.closest('[translate="no"]')) return;
    const next = translate(old);
    if (next !== old) node.setAttribute(name, next);
  }
  function all(root) {
    if (root.nodeType === Node.TEXT_NODE) return text(root);
    if (root.nodeType !== Node.ELEMENT_NODE) return;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) text(walk.currentNode);
    [root, ...root.querySelectorAll(ATTRIBUTES.map((name) => "[" + name + "]").join())].forEach((node) => ATTRIBUTES.forEach((name) => attribute(node, name)));
  }
  // Runs before the browser paints, so the Polish text does not flash.
  new MutationObserver((changes) => changes.forEach((change) => {
    if (change.type === "childList") change.addedNodes.forEach(all);
    else if (change.type === "characterData") text(change.target);
    else attribute(change.target, change.attributeName);
  })).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
  all(document.body);
})();
