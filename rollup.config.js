import { readFileSync } from "node:fs";
import resolve from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";
import terser from "@rollup/plugin-terser";
import replace from "@rollup/plugin-replace";
import json from "@rollup/plugin-json";

const packageJson = JSON.parse(readFileSync("./package.json", "utf8"));
const isDev = Boolean(process.env.DEV);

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
            values: { __VERSION__: JSON.stringify(packageJson.version) },
        }),
        resolve(),
        json({ preferConst: true }),
        typescript(),
        // Keep @license comments: Lit (BSD-3-Clause) requires its notice in the bundle
        !isDev && terser({ format: { comments: /@license|@preserve|^!/ } }),
    ],
};
