import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

// Os scripts do navegador entram por Nunjucks, não por imports JavaScript.
// Derivar a lista dos templates evita esconder um script novo sem uso.
const pasta = "frontend/templates";
const scripts = readdirSync(pasta, { recursive: true }).filter((f) => f.endsWith(".html"))
  .flatMap((f) => [...readFileSync(path.join(pasta, f), "utf8").replace(/\{#[\s\S]*?#\}/g, "")
    .matchAll(/estatico\(\s*['"](js\/[^'"]+\.js)['"]\s*\)/g)].map((m) => `frontend/static/${m[1]}`));

export default {
  entry: [
    "backend/servidor.js", "backend/cli.js",
    ...new Set(scripts),
    "frontend/fonte/construir.mjs", "frontend/fonte/tailwind.mjs",
    // O esbuild recebe estes caminhos como dados em PACOTES.
    "frontend/fonte/base.jsx", "frontend/fonte/login.jsx", "frontend/fonte/acoes.jsx", "frontend/fonte/mural.jsx", "frontend/fonte/graficos.jsx", "frontend/fonte/pesquisa.jsx",
    "scripts/*.mjs", "test/**/*.test.js",
    // O service worker e servido por caminho (/sw.js, visoes/push.js), nao por template.
    "frontend/static/js/sw.js",
  ],
  project: ["backend/**/*.js", "frontend/**/*.{js,jsx,mjs}", "scripts/**/*.mjs", "test/**/*.js"],
  ignore: ["frontend/static/js/*-react.js"], // Pacotes gerados, conferidos pelos testes de build.
  // O CLI é executado por caminho; o CSS importa o pacote Tailwind diretamente.
  // Playwright é instalado isoladamente em e2e/ pelo workflow meet-e2e.
  ignoreDependencies: ["@tailwindcss/cli", "tailwindcss", "playwright"],
};
