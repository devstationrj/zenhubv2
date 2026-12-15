// O React, uma vez só (15/12/2026). Antes cada ilha (login, acoes, mural, graficos,
// pesquisa) embutia a própria cópia, uns 190 KB cada: a tela das Métricas baixava e
// interpretava o React duas vezes; a do Mural, também.
//
// Este pacote (static/js/base-react.js) entra na página ANTES de qualquer ilha e deixa
// o React num objeto global; o construir.mjs faz os `import ... from "react"` das ilhas
// lerem daqui em vez de embutir tudo de novo.

import * as React from "react";
import * as ReactDOM from "react-dom";
import * as ReactDOMClient from "react-dom/client";
import * as JsxRuntime from "react/jsx-runtime";

globalThis.__zenReact = {
  "react": React,
  "react-dom": ReactDOM,
  "react-dom/client": ReactDOMClient,
  "react/jsx-runtime": JsxRuntime,
};
