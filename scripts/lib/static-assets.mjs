import { lstat, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { SEARCH_SCOPES, searchShardPath } from '../../lib/search-scopes.mjs';

export const MEBIBYTE = 1024 * 1024;
export const MAX_ASSET_BYTES = 25 * MEBIBYTE;
// Budget for each search shard on its own. The search client downloads exactly
// one shard, the reader's own locale and channel, so what a reader pays is the
// size of one shard; the total of all four costs no reader anything. This
// replaced a shared 24 MiB total, which had 1,255 bytes left after the Beta
// subscriptions guide (largest shard vi/beta at 6,538,204 bytes, 6.24 MiB).
// 7 MiB leaves about 0.76 MiB of growth on the largest shard and stays far below
// MAX_ASSET_BYTES. Raising it is a reviewed decision: re-run the search
// benchmark (`quality:benchmark`) and record the worst-shard figures.
export const SEARCH_SHARD_BUDGET_BYTES = 7 * MEBIBYTE;
export const MAX_STATIC_ASSET_FILES = 100_000;

// The pre-sharding combined endpoint. It must not ship: it would double the
// search payload and the client never requests it.
export const LEGACY_SEARCH_ASSET_PATH = 'api/search';

async function collectFiles(directory, root = directory, files = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filepath = join(directory, entry.name);
    if (entry.isDirectory()) {
      await collectFiles(filepath, root, files);
      continue;
    }

    const stats = await lstat(filepath);
    if (stats.isFile()) {
      files.push({ path: relative(root, filepath).split(sep).join('/'), size: stats.size });
    }
  }

  return files;
}

export function requiredSearchAssets() {
  return SEARCH_SCOPES.map(({ locale, channel }) => ({
    locale,
    channel,
    path: searchShardPath(locale, channel),
  }));
}

export async function inspectStaticAssets(
  outDir,
  {
    maxAssetBytes = MAX_ASSET_BYTES,
    searchShardBudgetBytes = SEARCH_SHARD_BUDGET_BYTES,
    maxFiles = MAX_STATIC_ASSET_FILES,
  } = {},
) {
  const files = await collectFiles(outDir);
  const byPath = new Map(files.map((file) => [file.path, file]));
  const requiredPaths = new Set(requiredSearchAssets().map((shard) => shard.path));
  const searchShards = requiredSearchAssets().map((shard) => {
    const file = byPath.get(shard.path);
    return { ...shard, size: file?.size ?? 0, missing: !file };
  });
  // Anything else under the search endpoint is a scope this site does not
  // serve. It must not ship at all; it is still measured against the shard
  // budget and counted in the reported total.
  const unexpectedSearchAssets = files
    .filter(
      (file) =>
        file.path.startsWith(`${LEGACY_SEARCH_ASSET_PATH}/`) && !requiredPaths.has(file.path),
    )
    .map((file) => ({ ...file }));
  const searchBytes = [...searchShards, ...unexpectedSearchAssets].reduce(
    (sum, entry) => sum + entry.size,
    0,
  );
  const overBudgetSearchShards = [...searchShards, ...unexpectedSearchAssets].filter(
    (entry) => entry.size > searchShardBudgetBytes,
  );
  const oversized = files.filter((file) => file.size > maxAssetBytes);

  return {
    files,
    maxFiles,
    oversized,
    searchShards,
    missingSearchShards: searchShards.filter((shard) => shard.missing),
    unexpectedSearchAssets,
    searchBytes,
    maxSearchShardBytes: Math.max(0, ...searchShards.map((shard) => shard.size)),
    searchShardBudgetBytes,
    overBudgetSearchShards,
    legacySearchAsset: byPath.get(LEGACY_SEARCH_ASSET_PATH),
    tooManyFiles: files.length > maxFiles,
    searchOverBudget: overBudgetSearchShards.length > 0,
  };
}

export function formatMebibytes(bytes) {
  return `${(bytes / MEBIBYTE).toFixed(2)} MiB`;
}
