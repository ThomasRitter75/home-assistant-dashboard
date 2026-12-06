import { readFileSync } from "node:fs";
import { basename } from "node:path";
import resolve from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";
import terser from "@rollup/plugin-terser";
import replace from "@rollup/plugin-replace";
import json from "@rollup/plugin-json";

const packageJson = JSON.parse(readFileSync("./package.json", "utf8"));
const isDev = Boolean(process.env.DEV);

// Fonts shipped next to the bundle (OFL-1.1, files mostly from Fontsource). Space
// Grotesk 500 is used for numbers, so Latin is enough; 600 is used for the
// header title, which may hold accented letters. It has no Cyrillic or Greek.
// The Inter subscript digits (the 2 in "CO2") are cut from the official
// Inter release by scripts/subset-inter-subscript.py, since no Fontsource
// subset has them
const fontSources = [
    {
        family: "HD Inter",
        weight: "100 900",
        css: "node_modules/@fontsource-variable/inter/wght.css",
        subsets: ["latin", "latin-ext", "cyrillic", "greek", "vietnamese"],
        file: (subset) =>
            `node_modules/@fontsource-variable/inter/files/inter-${subset}-wght-normal.woff2`,
        name: (subset) => `ha-dashboard-inter-${subset}.woff2`,
    },
    {
        family: "HD Inter",
        weight: "100 900",
        unicodeRange: "U+2080-2089",
        subsets: ["subscript"],
        file: () => "fonts/inter-subscript-wght-normal.woff2",
        name: (subset) => `ha-dashboard-inter-${subset}.woff2`,
    },
    {
        family: "HD Space Grotesk",
        weight: "500",
        css: "node_modules/@fontsource/space-grotesk/500.css",
        subsets: ["latin"],
        file: (subset) =>
            `node_modules/@fontsource/space-grotesk/files/space-grotesk-${subset}-500-normal.woff2`,
        name: (subset) => `ha-dashboard-space-grotesk-${subset}.woff2`,
    },
    {
        family: "HD Space Grotesk",
        weight: "600",
        css: "node_modules/@fontsource/space-grotesk/600.css",
        subsets: ["latin", "latin-ext"],
        file: (subset) =>
            `node_modules/@fontsource/space-grotesk/files/space-grotesk-${subset}-600-normal.woff2`,
        name: (subset) => `ha-dashboard-space-grotesk-${subset}-600.woff2`,
    },
];
const fontLicenses = [
    "node_modules/@fontsource-variable/inter/LICENSE",
    "node_modules/@fontsource/space-grotesk/LICENSE",
];
const fontLicenseName = "ha-dashboard-fonts-OFL.txt";

/**
 * Unicode range of one font file, read from the Fontsource CSS so it matches
 * the file. Each @font-face there follows a comment with the file's base name.
 */
function unicodeRange(css, file) {
    const name = basename(file, ".woff2");
    const start = css.indexOf(`/* ${name} */`);
    // Only this face's block, so a missing range cannot pick up the next one
    const end = css.indexOf("}", start);
    const block = start === -1 || end === -1 ? "" : css.slice(start, end);
    const match = block.match(/unicode-range:\s*([^;]+);/);
    if (!match) {
        throw new Error(`No unicode-range for ${name}`);
    }
    return match[1].trim();
}

const fonts = fontSources.flatMap((source) => {
    // Sources outside Fontsource give their range themselves
    const css = source.css ? readFileSync(source.css, "utf8") : "";
    return source.subsets.map((subset) => ({
        family: source.family,
        weight: source.weight,
        unicodeRange: source.unicodeRange ?? unicodeRange(css, source.file(subset)),
        source: source.file(subset),
        fileName: source.name(subset),
    }));
});

/** Copies the font files and their licence next to the bundle. */
function shipFonts() {
    return {
        name: "ship-fonts",
        buildStart() {
            for (const path of [...fonts.map((font) => font.source), ...fontLicenses]) {
                this.addWatchFile(path);
            }
        },
        generateBundle() {
            for (const font of fonts) {
                this.emitFile({
                    type: "asset",
                    fileName: font.fileName,
                    source: readFileSync(font.source),
                });
            }
            this.emitFile({
                type: "asset",
                fileName: fontLicenseName,
                source: fontLicenses
                    .map((path) => readFileSync(path, "utf8").trim())
                    .join("\n\n---\n\n"),
            });
        },
    };
}

export default {
    input: "src/index.ts",
    output: {
        file: "dist/ha-dashboard.js",
        format: "es",
        sourcemap: isDev,
        inlineDynamicImports: true,
    },
    plugins: [
        replace({
            preventAssignment: true,
            values: {
                __VERSION__: JSON.stringify(packageJson.version),
                __FONT_FACES__: JSON.stringify(
                    fonts.map(({ family, weight, unicodeRange, fileName }) => ({
                        family,
                        weight,
                        unicodeRange,
                        fileName,
                    })),
                ),
            },
        }),
        resolve(),
        json({ preferConst: true }),
        typescript(),
        shipFonts(),
        // Keep @license comments: Lit (BSD-3-Clause) requires its notice in the bundle
        !isDev && terser({ format: { comments: /@license|@preserve|^!/ } }),
    ],
};
