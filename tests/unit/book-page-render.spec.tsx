import { expect, test } from '@playwright/test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import BookCleanerPage from '../../app/book/[cleanerId]/page';

test('book page renders the notice and quote link', () => {
  const html = renderToStaticMarkup(React.createElement(BookCleanerPage));
  expect(html).toContain('Instant booking is currently unavailable');
  expect(html).toContain('href="/quote-request"');
});
