import globals from "globals";

const regras = {
  "no-undef": "error",
  // Argumentos fazem parte de contratos de callbacks (Express, streams, eventos).
  "no-unused-vars": ["error", { args: "none", caughtErrors: "none", ignoreRestSiblings: true }],
  "no-dupe-keys": "error",
  "no-dupe-args": "error",
  "no-unreachable": "error",
  "no-unused-private-class-members": "error",
  "no-constant-condition": "error",
  "no-unsafe-finally": "error",
};

export default [
  { ignores: ["frontend/static/js/*-react.js", "node_modules/**", ".next/**", ".venv/**"] },
  {
    files: ["backend/**/*.js", "scripts/*.mjs", "frontend/fonte/{construir,tailwind}.mjs", "*.config.js"],
    languageOptions: { ecmaVersion: "latest", sourceType: "module", globals: globals.node },
    rules: regras,
  },
  {
    files: ["frontend/static/js/*.js"],
    ignores: ["frontend/static/js/wiki-editor.js", "frontend/static/js/wiki-markdown.js"],
    languageOptions: { ecmaVersion: "latest", sourceType: "script", globals: globals.browser },
    rules: regras,
  },
  {
    files: ["frontend/static/js/wiki-editor.js", "frontend/static/js/wiki-markdown.js"],
    languageOptions: { ecmaVersion: "latest", sourceType: "module", globals: globals.browser },
    rules: regras,
  },
];
