// Registers the fonts shipped next to the bundle (Inter and Space Grotesk,
// OFL-1.1). @font-face inside a shadow root has no effect, so the faces go to
// the document; cards use them through --hd-font and --hd-font-num

interface FontFaceSpec {
    family: string;
    weight: string;
    unicodeRange: string;
    fileName: string;
}

declare const __VERSION__: string;
// Filled in at build time from the Fontsource CSS or the range given in
// rollup.config.js
declare const __FONT_FACES__: FontFaceSpec[];

const registeredKey = Symbol.for("ha-dashboard.fonts");

/**
 * Adds the font faces once per page. They load lazily: the browser fetches a
 * file only when it renders a character in that file's unicode range.
 */
export function registerFonts(): void {
    const page = window as unknown as Record<symbol, boolean>;
    if (page[registeredKey] || !("fonts" in document)) {
        return;
    }
    page[registeredKey] = true;
    for (const face of __FONT_FACES__) {
        // Relative to this bundle, e.g. /hacsfiles/<repository>/; the version
        // busts HA's long cache after an update
        const url = new URL(`./${face.fileName}?v=${__VERSION__}`, import.meta.url);
        document.fonts.add(
            new FontFace(face.family, `url("${url.href}") format("woff2")`, {
                weight: face.weight,
                style: "normal",
                unicodeRange: face.unicodeRange,
                display: "swap",
            }),
        );
    }
}
