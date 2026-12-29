const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { translator } = require("./language.js");
const words = require("./language-en.js");

const translate = translator(words);
// Not translated on purpose: the admin panel, the terms, and texts that go to the agent and not to the page.
const POLISH_FILES = new Set(["admin.js", "legal.js", "language-en.js", "language.js", "config.js", "login.js", "editor-pack.js"]);
const TO_AGENT = [/^Punkt wyjścia: /, /^oficjalna gra /, /^wszyscy razem/, /^Zgadzam się na ten plan/, /Zamawiam nowe modele/, / Życia na początku/];

describe("English of the site", () => {
  it("translates whole texts, texts with numbers and joined texts", () => {
    assert.equal(translate("Zaloguj"), "Sign in");
    assert.equal(translate("  Zaloguj "), "  Sign in ");
    assert.equal(translate("Koszt: około 640 kredytów Tripo (16 × 40). Masz 600. Brakuje 40. Starczy na 15."), "Cost: about 640 Tripo credits (16 × 40). You have 600. 40 missing. Enough for 15.");
    assert.equal(translate("1v1 i 2v2 · widok izometryczny"), "1v1 and 2v2 · isometric view");
    assert.equal(translate("Szkic · wersja 2 · trudność na start: średnia · razem koszt około 0,42 USD · czas 7 s"), "Draft · version 2 · difficulty at the start: medium · in total cost about 0.42 USD · time 7 s");
    assert.equal(translate("Wybrane: 2. Przed budową mapy pokaże, co dostanie który budynek, i będzie można to zmienić. Zmienia się tylko wygląd."), "Chosen: 2. Before building the map it shows which building gets which model, and you can change that. Only the look changes.");
    assert.equal(translate("Wieża Aniołów MOBA"), "MOBA Angel Tower");
    assert.equal(translate("Opublikuj mapę. Wszyscy zobaczą nazwę, autora i pracę agenta: koszt około 0,42 USD · czas 7 s."), "Publish the map. Everyone will see the name, the author and the work of the agent: cost about 0.42 USD · time 7 s.");
    assert.equal(translate(" 0,45 "), " 0.45 ");
    assert.equal(translate("Kup za 10,00 zł"), "Buy for PLN 10.00");
  });

  it("leaves what it does not know", () => {
    assert.equal(translate("Straż Świtu"), "Straż Świtu");
    assert.equal(translate("12:30"), "12:30");
    // A short pattern must not take a sentence of a player apart.
    assert.equal(translate("Bagno i pająki. Dużo wody."), "Bagno i pająki. Dużo wody.");
  });

  it("has every place of a hole in the translation", () => {
    Object.entries(words).forEach(([from, to]) => {
      const holes = from.split("{}").length - 1;
      assert.deepEqual([...to.matchAll(/\{(\d)\}/g)].map((match) => Number(match[1])).sort(), Array.from({ length: holes }, (_, index) => index + 1), from);
    });
  });

  it("knows every Polish text of the pages for players", () => {
    const keys = Object.keys(words).flatMap((key) => key.split("{}"));
    const known = (text) => translate(text) !== text || Object.hasOwn(words, text.trim()) || keys.some((key) => key.includes(text.trim()));
    const missing = fs.readdirSync(__dirname).filter((name) => name.endsWith(".js") && !name.endsWith(".test.js") && !POLISH_FILES.has(name)).flatMap((name) => {
      const code = fs.readFileSync(path.join(__dirname, name), "utf8").replace(/^\s*\/\/.*$/gm, "");
      return [...code.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)].map((match) => JSON.parse('"' + match[1] + '"').replace(/<[^>]+>/g, "").replace(/^ · | · $/g, ""))
        .filter((text) => /[ąćęłńóśźż]/i.test(text) && !TO_AGENT.some((rule) => rule.test(text)))
        // A part of a longer text ends or starts in the middle of a sentence.
        .filter((text) => !known(text) && !text.split(/(?<=[.!?…]) /).filter((part) => /\p{L}/u.test(part)).every((part) => known(part.replace(/^[.,)(: ]+|[(: ]+$/g, ""))))
        .map((text) => name + ": " + text);
    });
    assert.deepEqual([...new Set(missing)], []);
  });
});
