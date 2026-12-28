import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import {
  cliCommandSegmentsFromTitle,
  legacyCliSamplesParentPath,
  resolveCliReferenceHref,
} from '../lib/cli-reference-routes.mjs';

const channels = ['stable', 'beta'];
const locales = ['en', 'vi'];

function walkMdx(dir, locale, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkMdx(full, locale, acc);
      continue;
    }
    if (!entry.name.endsWith(`.${locale}.mdx`)) continue;
    acc.push(full);
  }
  return acc;
}

function inventory(channel, locale) {
  const dir = path.join('content/docs', channel, 'reference/cli');
  return walkMdx(dir, locale).map((full) => {
    const source = readFileSync(full, 'utf8');
    const title = /^title:\s+(.+)$/m.exec(source)?.[1]?.trim();
    const rel = path.relative(dir, full).split(path.sep).join('/');
    const storagePath = `${channel}/reference/cli/${rel}`;
    const withoutLocale = rel.replace(new RegExp(`\\.${locale}\\.mdx$`), '');
    const parts = withoutLocale.split('/');
    if (parts.at(-1) === 'index') parts.pop();
    const slugs = [channel, 'reference', 'cli', ...parts];
    return {
      file: withoutLocale,
      path: storagePath,
      title,
      data: { title },
      slugs,
      url: `/${locale}/${slugs.join('/')}`,
    };
  });
}

test('publishes unique nested authored routes with EN+VI parity per channel and beta ⊇ stable', () => {
  // Expected counts: stable = channels.stable.tag surface; beta = stable + any
  // new command groups authored ahead of the next stable promote. Beta must
  // strictly contain every stable route so promotion is a safe whole-copy;
  // beta-only routes are the delta the next promote will publish.
  const expected = {
    stable: 343,
    beta: 362,
  };
  const shapes = new Map();
  for (const channel of channels) {
    const channelExpected = expected[channel];
    for (const locale of locales) {
      const pages = inventory(channel, locale);
      const routes = pages.map((page) => page.slugs.slice(1).join('/'));
      assert.equal(pages.length, channelExpected, `${channel}/${locale} authored page count`);
      assert.equal(new Set(routes).size, channelExpected, `${channel}/${locale} route collisions`);
      assert.ok(routes.every((route) => !/[\s]|%20/i.test(route)));
      shapes.set(`${channel}/${locale}`, routes.sort());
    }
  }

  // EN and VI must match within each channel (locale parity).
  assert.deepEqual(shapes.get('stable/vi'), shapes.get('stable/en'), 'stable EN/VI parity');
  assert.deepEqual(shapes.get('beta/vi'), shapes.get('beta/en'), 'beta EN/VI parity');

  // Beta must be a strict superset of stable (contains every stable route).
  const stableRoutes = new Set(shapes.get('stable/en'));
  const betaRoutes = new Set(shapes.get('beta/en'));
  const missing = [...stableRoutes].filter((route) => !betaRoutes.has(route));
  assert.deepEqual(missing, [], 'stable routes missing from beta');

  const stable = shapes.get('stable/en');
  assert.ok(stable.includes('reference/cli'));
  assert.ok(stable.includes('reference/cli/agents'));
  assert.ok(stable.includes('reference/cli/agents/install'));
  assert.ok(stable.includes('reference/cli/config/prefs/set'));
});

test('title segments match nested filesystem paths', () => {
  for (const page of inventory('beta', 'en')) {
    if (page.file === 'index') continue;
    const segments = cliCommandSegmentsFromTitle(page.title);
    assert.deepEqual(page.slugs.slice(3), segments, page.path);
  }
});

test('rewrites nested, legacy flat, and generated hrefs within the current channel', () => {
  const pages = channels.flatMap((channel) => inventory(channel, 'en'));
  assert.equal(
    resolveCliReferenceHref(
      './projects-list',
      pages,
      'beta/reference/cli/projects/add.en.mdx',
    ),
    '/en/beta/reference/cli/projects/list',
  );
  assert.equal(
    resolveCliReferenceHref(
      './ak%20content%20queue%20list',
      pages,
      'beta/reference/cli/content/queue/cancel.en.mdx',
    ),
    '/en/beta/reference/cli/content/queue/list',
  );
  assert.equal(
    resolveCliReferenceHref(
      './watch-dry-run',
      pages,
      'beta/reference/cli/watch/start.en.mdx',
    ),
    '/en/beta/reference/cli/watch/dry-run',
  );
  assert.equal(
    resolveCliReferenceHref(
      '../reference/cli',
      pages,
      'beta/getting-started/quickstart.en.mdx',
    ),
    '/en/beta/reference/cli',
  );
  assert.equal(
    resolveCliReferenceHref(
      '../../../reference/cli/kit/init',
      pages,
      'beta/kits/engineer/hooks/index.en.mdx',
    ),
    '/en/beta/reference/cli/kit/init',
  );
  assert.equal(
    resolveCliReferenceHref(
      '../reference/cli-samples/ak%20gui',
      pages,
      'beta/desktop-app/index.en.mdx',
    ),
    '/en/beta/reference/cli/gui',
  );
  assert.equal(
    resolveCliReferenceHref(
      '../cli/ak_config_prefs_set#usage',
      pages,
      'beta/reference/example.en.mdx',
    ),
    '/en/beta/reference/cli/config/prefs/set#usage',
  );
  assert.equal(
    resolveCliReferenceHref(
      './doctor',
      pages,
      'beta/reference/cli/index.en.mdx',
    ),
    '/en/beta/reference/cli/doctor',
  );
});

test('leaves nested relative CLI links to ordinary relative resolution', () => {
  const pages = channels.flatMap((channel) => inventory(channel, 'en'));
  for (const [href, parentPath] of [
    ['./alias/index', 'beta/reference/cli/secrets/index.en.mdx'],
    ['./recovery/index', 'beta/reference/cli/secrets/index.en.mdx'],
    ['./link/index', 'beta/reference/cli/skills/index.en.mdx'],
    ['./features/list', 'beta/reference/cli/index.en.mdx'],
  ]) {
    assert.equal(resolveCliReferenceHref(href, pages, parentPath), undefined, href);
  }
});

test('rebases non-CLI relatives from the legacy flat authored directory', () => {
  assert.equal(
    legacyCliSamplesParentPath('beta/reference/cli/kit/install.en.mdx'),
    'beta/reference/cli-samples/__legacy__.en.mdx',
  );
  assert.equal(
    legacyCliSamplesParentPath('stable/reference/cli/kit/install.vi.mdx'),
    'stable/reference/cli-samples/__legacy__.vi.mdx',
  );
});

test('a one-segment relative link to a real file wins over the command stem', () => {
  for (const locale of locales) {
    const pages = channels.flatMap((channel) => inventory(channel, locale));
    for (const [href, parentPath, expected] of [
      // `index` is the parent group, not the first index page in the list.
      ['./index', 'beta/reference/cli/skills/unlink', 'beta/reference/cli/skills'],
      ['../index', 'beta/reference/cli/skills/link/index', 'beta/reference/cli/skills'],
      [
        './index#add-a-new-skill',
        'beta/reference/cli/skills/kit/init',
        'beta/reference/cli/skills/kit#add-a-new-skill',
      ],
      // A sibling wins over the top-level command of the same name.
      ['./watch', 'beta/reference/cli/host/gate', 'beta/reference/cli/host/watch'],
      ['./watch', 'stable/reference/cli/host/index', 'stable/reference/cli/host/watch'],
      ['../audit', 'beta/reference/cli/skills/security/index', 'beta/reference/cli/skills/audit'],
      // A group directory resolves through its index file.
      ['./link', 'beta/reference/cli/skills/unlink', 'beta/reference/cli/skills/link'],
    ]) {
      assert.equal(
        resolveCliReferenceHref(href, pages, `${parentPath}.${locale}.mdx`),
        `/${locale}/${expected}`,
        `${locale} ${parentPath} ${href}`,
      );
    }
  }
});

test('an untranslated sibling is found by its English path', () => {
  const pages = [
    {
      path: 'beta/reference/cli/host/watch.en.mdx',
      url: '/vi/beta/reference/cli/host/watch',
      data: { title: 'ak host watch' },
    },
  ];
  assert.equal(
    resolveCliReferenceHref('./watch', pages, 'beta/reference/cli/host/gate.vi.mdx'),
    '/vi/beta/reference/cli/host/watch',
  );
});

// Every page of a channel as the site lists it for one locale: the translated
// file where there is one, the English file otherwise.
function channelPages(channel, locale) {
  const files = new Map();
  for (const name of readdirSync(path.join('content/docs', channel), { recursive: true })) {
    const match = /^(.+?)(?:\.(en|vi))?\.mdx$/.exec(name.split(path.sep).join('/'));
    if (!match) continue;
    const [file, route, language = 'en'] = match;
    if (language === locale || (language === 'en' && !files.has(route))) {
      files.set(route, file);
    }
  }
  return [...files].map(([route, file]) => {
    const source = readFileSync(path.join('content/docs', channel, file), 'utf8');
    const title = /^title:\s+(.+)$/m.exec(source)?.[1]?.trim();
    const slugs = [channel, ...route.split('/')];
    if (slugs.at(-1) === 'index') slugs.pop();
    return {
      route: `${channel}/${route}`,
      path: `${channel}/${file}`,
      source,
      data: { title },
      slugs,
      url: `/${locale}/${slugs.join('/')}`,
    };
  });
}

test('no relative link to an existing page is resolved to another one', () => {
  for (const channel of channels) {
    for (const locale of locales) {
      const pages = channelPages(channel, locale);
      const byRoute = new Map(pages.map((page) => [page.route, page]));
      const wrong = [];
      let checked = 0;
      for (const page of pages) {
        const prose = page.source.replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1/gm, '');
        for (const [, href] of prose.matchAll(/\]\((\.\.?\/[^)\s]*)/g)) {
          const [relativePath] = href.split('#');
          const hash = href.slice(relativePath.length);
          const target = path.posix.join(path.posix.dirname(page.path), relativePath);
          const sibling = byRoute.get(target) ?? byRoute.get(`${target}/index`);
          if (!sibling) continue;
          checked += 1;
          // `undefined` leaves the href to ordinary relative resolution.
          const actual = resolveCliReferenceHref(href, pages, page.path);
          if (actual !== undefined && actual !== `${sibling.url}${hash}`) {
            wrong.push(`${page.path}: ${href} -> ${actual}, not ${sibling.url}${hash}`);
          }
        }
      }
      assert.ok(checked > 0, `${channel}/${locale} has no relative links to check`);
      assert.deepEqual(wrong, [], `${channel}/${locale} misresolved links`);
    }
  }
});
