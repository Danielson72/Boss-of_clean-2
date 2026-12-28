import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

// Compile the page with TypeScript's own React JSX transform instead of
// importing it, so the render does not depend on the test runner's JSX
// handling (which differs between Playwright versions).
function loadBookPage(): React.ComponentType {
  const file = resolve(process.cwd(), 'app/book/[cleanerId]/page.tsx');
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} as { default?: React.ComponentType } };
  new Function('require', 'module', 'exports', outputText)(createRequire(file), mod, mod.exports);
  if (!mod.exports.default) throw new Error('book page has no default export');
  return mod.exports.default;
}

test('book page renders the notice and quote link for any visitor', () => {
  const html = renderToStaticMarkup(React.createElement(loadBookPage()));

  expect(html).toContain('Instant booking is currently unavailable');
  expect(html).toContain('href="/quote-request"');
  expect(html).toContain('href="/search"');
});
