#!/usr/bin/env node
/**
 * Git merge driver for the language files in src/localize/languages/.
 *
 * Two branches that both add texts touch the end of all 30 files and
 * conflict on every one of them. The files are flat objects of strings, so
 * this driver merges them key by key: keys added on either side are kept,
 * a change on one side wins over an unchanged other side, a key deleted on
 * one side and unchanged on the other is deleted. Only a key that both sides
 * changed in different ways is a real conflict: the driver then keeps our
 * version of the file and exits with 1, so Git reports the conflict.
 *
 * Set it up once per clone (all worktrees share it):
 *
 *     git config merge.i18n-keys.name "Language files, merged key by key"
 *     git config merge.i18n-keys.driver "node scripts/merge-i18n.mjs %O %A %B %P"
 *     echo "src/localize/languages/*.json merge=i18n-keys" >> .git/info/attributes
 *
 * Git passes the common ancestor (%O), our version (%A, also the result) and
 * theirs (%B); %P is the path, used only in messages.
 */
import { readFileSync, writeFileSync } from "node:fs";

const [basePath, oursPath, theirsPath, shownPath = oursPath] = process.argv.slice(2);

function readTexts(path) {
    const text = readFileSync(path, "utf8");
    // A file that one side added has an empty ancestor
    return text.trim() === "" ? {} : JSON.parse(text);
}

/**
 * Puts the key that `theirs` added right after the key that comes before it
 * there, so new texts stay next to the texts of the same card.
 */
function insertAfter(entries, key, value, previousKey) {
    const index =
        previousKey === undefined ? -1 : entries.findIndex(([name]) => name === previousKey);
    if (index === -1) {
        entries.push([key, value]);
        return;
    }
    entries.splice(index + 1, 0, [key, value]);
}

let base;
let ours;
let theirs;
try {
    base = readTexts(basePath);
    ours = readTexts(oursPath);
    theirs = readTexts(theirsPath);
} catch (error) {
    // Not valid JSON on some side: leave it to the person merging
    console.error(`merge-i18n: ${shownPath}: ${error.message}`);
    process.exit(1);
}

const conflicts = [];
const entries = Object.entries(ours).filter(([key, value]) => {
    const deletedByThem = Object.hasOwn(base, key) && !Object.hasOwn(theirs, key);
    return !(deletedByThem && base[key] === value);
});
let previousKey;
for (const [key, value] of Object.entries(theirs)) {
    const index = entries.findIndex(([name]) => name === key);
    if (index === -1) {
        const deletedByUs = Object.hasOwn(base, key) && !Object.hasOwn(ours, key);
        if (!deletedByUs) {
            insertAfter(entries, key, value, previousKey);
        } else if (base[key] !== value) {
            conflicts.push(key);
        }
    } else {
        const ourValue = entries[index][1];
        const changedByUs = ourValue !== base[key];
        const changedByThem = value !== base[key];
        if (changedByThem && !changedByUs) {
            entries[index][1] = value;
        } else if (changedByThem && changedByUs && value !== ourValue) {
            conflicts.push(key);
        }
    }
    if (entries.some(([name]) => name === key)) {
        previousKey = key;
    }
}

if (conflicts.length > 0) {
    console.error(`merge-i18n: ${shownPath}: both sides changed ${conflicts.join(", ")}`);
    process.exit(1);
}
writeFileSync(oursPath, `${JSON.stringify(Object.fromEntries(entries), null, 4)}\n`);
