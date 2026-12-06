// Verifies that every translation file has exactly the keys of en.json,
// keeps all {placeholders} and is registered in languages.ts.
// Plural groups (en.json has "<base>_other") are checked per language
// against Intl.PluralRules of this Node version instead
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const directory = "src/localize/languages";
const english = JSON.parse(readFileSync(join(directory, "en.json"), "utf8"));
const registry = readFileSync("src/localize/languages.ts", "utf8");
const problems = [];

function placeholders(text) {
    return (text.match(/\{\w+\}/g) ?? []).sort().join(",");
}

const files = readdirSync(directory).filter((file) => file.endsWith(".json"));
const pluralCategories = ["zero", "one", "two", "few", "many", "other"];
const pluralPattern = new RegExp(`^(.+)_(${pluralCategories.join("|")})$`);

/** Base name of a plural key, if en.json has a plural group for it. */
function pluralBase(key) {
    const match = key.match(pluralPattern);
    return match && Object.hasOwn(english, `${match[1]}_other`) ? match[1] : undefined;
}

const pluralBases = [...new Set(Object.keys(english).map(pluralBase).filter(Boolean))];

function checkPlurals(language, translations) {
    const rules = new Intl.PluralRules(language);
    const allowed = rules.resolvedOptions().pluralCategories;
    const needed = new Set(["other"]);
    // A form may leave out {count} ("Ein Licht an") only if it stands for
    // exactly one number, unlike Russian "one", which also covers 21, 31 …
    const numbers = new Map();
    for (let count = 0; count <= 200; count += 1) {
        const category = rules.select(count);
        needed.add(category);
        numbers.set(category, (numbers.get(category) ?? 0) + 1);
    }
    for (const base of pluralBases) {
        const expected = placeholders(english[`${base}_other`]);
        for (const category of needed) {
            const text = translations[`${base}_${category}`];
            if (typeof text !== "string" || !text.trim()) {
                problems.push(`${language}: missing plural form "${base}_${category}"`);
            }
        }
        for (const category of pluralCategories) {
            const text = translations[`${base}_${category}`];
            if (text === undefined) {
                continue;
            }
            if (!allowed.includes(category)) {
                problems.push(`${language}: "${base}_${category}" is not a plural form here`);
            }
            const found = placeholders(text);
            const withoutCount = expected
                .split(",")
                .filter((name) => name !== "{count}")
                .join(",");
            if (found !== expected && !(numbers.get(category) === 1 && found === withoutCount)) {
                problems.push(`${language}: placeholders differ in "${base}_${category}"`);
            }
        }
    }
}

for (const file of files) {
    const language = file.replace(/\.json$/, "");
    const translations = JSON.parse(readFileSync(join(directory, file), "utf8"));

    for (const key of Object.keys(english)) {
        if (pluralBase(key)) {
            continue;
        }
        const text = translations[key];
        if (typeof text !== "string" || !text.trim()) {
            problems.push(`${language}: missing "${key}"`);
        } else if (placeholders(text) !== placeholders(english[key])) {
            problems.push(`${language}: placeholders differ in "${key}"`);
        }
    }

    checkPlurals(language, translations);

    for (const key of Object.keys(translations)) {
        if (!Object.hasOwn(english, key) && !pluralBase(key)) {
            problems.push(`${language}: unknown key "${key}"`);
        }
    }

    if (!registry.includes(`./languages/${file}`)) {
        problems.push(`${language}: not registered in languages.ts`);
    }
}

if (problems.length > 0) {
    for (const problem of problems) {
        console.error(`✗ ${problem}`);
    }
    console.error(`${problems.length} problem(s) in ${files.length} languages.`);
    process.exit(1);
}

console.log(
    `✓ ${files.length} languages, ${Object.keys(english).length} keys in en.json ` +
        `(${pluralBases.length} plural groups, Node ${process.versions.node}).`,
);
