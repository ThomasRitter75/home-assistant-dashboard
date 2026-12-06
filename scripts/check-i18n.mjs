// Verifies that every translation file has exactly the keys of en.json,
// keeps all {placeholders} and is registered in languages.ts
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

for (const file of files) {
    const language = file.replace(/\.json$/, "");
    const translations = JSON.parse(readFileSync(join(directory, file), "utf8"));

    for (const key of Object.keys(english)) {
        const text = translations[key];
        if (typeof text !== "string" || !text.trim()) {
            problems.push(`${language}: missing "${key}"`);
        } else if (placeholders(text) !== placeholders(english[key])) {
            problems.push(`${language}: placeholders differ in "${key}"`);
        }
    }

    for (const key of Object.keys(translations)) {
        if (!Object.hasOwn(english, key)) {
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

console.log(`✓ ${files.length} languages, ${Object.keys(english).length} keys each.`);
