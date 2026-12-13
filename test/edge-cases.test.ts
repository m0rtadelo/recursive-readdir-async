import assert from 'assert';
import fs from 'fs';
import path from 'path';
import * as rra from '../src/index';

/**
 * Recursively creates a directory (and parents) if it does not exist.
 * @param route directory path to create
 * @returns void
 */
function createDir(route: string): void {
  fs.mkdirSync(route, { recursive: true });
}

/**
 * Writes a text file (creating parent directories as needed).
 * @param route file path to write
 * @param content file content
 * @returns void
 */
function writeFile(route: string, content: string): void {
  createDir(path.dirname(route));
  fs.writeFileSync(route, content);
}

/**
 * Removes a directory tree if present.
 * @param route directory path to remove (must not be a root-like path)
 * @returns void
 */
function removeTree(route: string): void {
  fs.rmSync(route, { recursive: true, force: true });
}

/**
 * Collects every item of a possibly nested (TREE-mode) result into a flat
 * array, following `content` recursively.
 * @param items result items to flatten
 * @returns flat array with every item found at any depth
 */
function flatten(items: Array<rra.IFile | rra.IFolder>): Array<rra.IFile | rra.IFolder> {
  const out: Array<rra.IFile | rra.IFolder> = [];
  for (const item of items) {
    out.push(item);
    const content = (item as rra.IFolder).content;
    if (Array.isArray(content)) {
      out.push(...flatten(content));
    }
  }
  return out;
}

describe('edge cases: module exports', function() {
  it('should export LIST and TREE as distinct numeric mode constants', function() {
    assert.strictEqual(typeof rra.LIST, 'number', 'LIST must be a number');
    assert.strictEqual(typeof rra.TREE, 'number', 'TREE must be a number');
    assert.notStrictEqual(rra.LIST, rra.TREE, 'LIST and TREE must differ');
  });
  it('should expose usable FS and PATH module references', function() {
    assert.strictEqual(typeof rra.FS.stat, 'function', 'FS must expose stat');
    assert.strictEqual(typeof rra.FS.readdir, 'function', 'FS must expose readdir');
    assert.strictEqual(typeof rra.PATH.extname, 'function', 'PATH must expose extname');
  });
});

describe('edge cases: fixture tree', function() {
  const root = './test/__edge__';

  beforeAll(function() {
    // Deterministic fixture, isolated from the fixtures of index.test.ts
    removeTree(root);
    createDir(root + '/empty/inner-empty');
    writeFile(root + '/data/hello.txt', 'hello');
    writeFile(root + '/data/empty.txt', '');
    writeFile(root + '/data/archive.tar.gz', 'gz');
    writeFile(root + '/data/noext', '1234');
    writeFile(root + '/data/.hidden', 'hidden');
    fs.writeFileSync(root + '/data/ñandú.txt', Buffer.from('ñandú', 'utf8'));
    // 40 sibling files: exercises the bounded-concurrency sibling pool
    // (SIBLING_CONCURRENCY is 16, so n=40 spans several worker rounds)
    createDir(root + '/many');
    for (let i = 0; i < 40; i++) {
      fs.writeFileSync(path.join(root, 'many', 'file' + String(i).padStart(2, '0') + '.txt'), 'x');
    }
    // 3-level chain: used to verify the `deep` option numbering
    writeFile(root + '/chain/x1/x2/x3/file.txt', 'deep');
  });

  afterAll(function() {
    removeTree(root);
  });

  it('should list every file of a directory with more siblings than the concurrency pool (40 items)', async function() {
    const res:any = await rra.list(root + '/many');
    assert.ok(Array.isArray(res), 'result must be an array');
    assert.strictEqual(res.length, 40, 'all 40 siblings must be listed, got ' + res.length);
    const names = new Set(res.map((i:any) => i.name));
    assert.strictEqual(names.size, 40, 'names must be unique');
    assert.ok(names.has('file39.txt'), 'last sibling must be present');
  });

  it('should carry Buffer versions of name/path/fullname consistent with the string versions', async function() {
    const res:any = await rra.list(root + '/data', { include: ['hello.txt'], recursive: false });
    assert.strictEqual(res.length, 1, 'expected exactly one item');
    const item = res[0];
    assert.ok(Buffer.isBuffer(item.nameb), 'nameb must be a Buffer');
    assert.ok(Buffer.isBuffer(item.pathb), 'pathb must be a Buffer');
    assert.ok(Buffer.isBuffer(item.fullnameb), 'fullnameb must be a Buffer');
    assert.strictEqual(item.nameb.toString(), item.name, 'nameb must match name');
    assert.strictEqual(item.pathb.toString(), item.path, 'pathb must match path');
    assert.strictEqual(item.fullnameb.toString(), item.fullname, 'fullnameb must match fullname');
  });

  it('should extract only the last extension and keep dots in the title (multi-dot filename)', async function() {
    const res:any = await rra.list(root + '/data', { include: ['archive.tar.gz'], extensions: true, recursive: false });
    assert.strictEqual(res.length, 1, 'expected exactly one item');
    assert.strictEqual(res[0].title, 'archive.tar', 'title must keep inner dots');
    assert.strictEqual(res[0].extension, '.gz', 'extension must be the last one');
  });

  it('should lowercase uppercase extensions', async function() {
    writeFile(root + '/data/UPPER.TxT', 'case');
    try {
      const res:any = await rra.list(root + '/data', { include: ['UPPER.TxT'], extensions: true, recursive: false });
      assert.strictEqual(res[0].extension, '.txt', 'extension must be lowercased');
      assert.strictEqual(res[0].title, 'UPPER', 'title must keep the original case');
    } finally {
      fs.rmSync(root + '/data/UPPER.TxT', { force: true });
    }
  });

  it('should list hidden (dot-prefixed) files by default', async function() {
    const res:any = await rra.list(root + '/data', { include: ['.hidden'], recursive: false });
    assert.strictEqual(res.length, 1, 'dotfiles must not be filtered out');
    assert.strictEqual(res[0].name, '.hidden');
  });

  it('should handle unicode filenames correctly', async function() {
    const res:any = await rra.list(root + '/data', { include: ['ñandú'], recursive: false });
    assert.strictEqual(res.length, 1, 'unicode filename must be listed');
    assert.strictEqual(res[0].name, 'ñandú.txt');
  });

  it('should return an empty array for an empty directory in LIST mode', async function() {
    const res:any = await rra.list(root + '/empty');
    assert.ok(Array.isArray(res), 'result must be an array');
    assert.strictEqual(res.length, 0, 'empty directory must yield no items');
  });

  it('should list empty folders in LIST mode when ignoreFolders is false', async function() {
    const res:any = await rra.list(root + '/empty', { ignoreFolders: false, recursive: false });
    assert.strictEqual(res.length, 1, 'the child folder must be listed');
    assert.strictEqual(res[0].name, 'inner-empty');
    assert.strictEqual(res[0].isDirectory, true, 'folder must be flagged as directory');
  });

  it('should list empty folders in TREE mode (ignoreFolders false) with undefined content', async function() {
    const res:any = await rra.list(root + '/empty', { mode: rra.TREE, ignoreFolders: false, recursive: true });
    assert.strictEqual(res.length, 1, 'the empty folder must appear in the tree');
    assert.strictEqual(res[0].content, undefined, 'empty folder must have no content');
  });

  it('should number depth correctly along a nested chain (deep option)', async function() {
    const res:any = await rra.list(root, { mode: rra.TREE, deep: true, ignoreFolders: false, recursive: true });
    const chain = res.find((i:any) => i.name === 'chain');
    const x1 = chain && Array.isArray(chain.content) ? chain.content.find((i:any) => i.name === 'x1') : undefined;
    const file = x1 && Array.isArray(x1.content) ?
      flatten(x1.content).find((i:any) => i.name === 'file.txt') : undefined;
    assert.ok(chain, 'chain folder must be listed');
    assert.strictEqual(chain.deep, 0, 'top-level item must start at depth 0');
    assert.strictEqual(x1.deep, 1, 'first nesting level must be depth 1');
    assert.ok(file, 'nested file must be reachable through the tree');
    // x1=1, x2=2, x3=3, so the file inside x3 sits at depth 4
    assert.strictEqual(file.deep, 4, 'file inside x1/x2/x3 must be depth 4');
  });

  it('should set depth 0 for every top-level item when recursive is false', async function() {
    const res:any = await rra.list(root, { deep: true, ignoreFolders: false, recursive: false });
    assert.ok(res.length >= 4, 'all top-level folders must be listed');
    for (const item of res) {
      assert.strictEqual(item.deep, 0, 'non-recursive listing must not advance depth: ' + item.name);
    }
  });

  it('should attach a fs.Stats object with correct metadata when stats is true', async function() {
    const res:any = await rra.list(root + '/data', { include: ['hello.txt'], stats: true, recursive: false });
    assert.strictEqual(res.length, 1);
    const stats = res[0].stats;
    assert.ok(stats instanceof fs.Stats, 'stats must be a fs.Stats instance');
    assert.strictEqual(stats.size, 5, 'stats.size must match the file size');
    // NOTE: `instanceof Date` is unreliable under jest on recent Node versions
    // (cross-realm objects fail the check even for real fs results), so the
    // Date-ness is verified structurally instead
    assert.ok(typeof stats.mtime?.getTime === 'function', 'stats.mtime must be Date-like');
    assert.strictEqual(stats.isDirectory(), false, 'stats must report a file');
  });

  it('should attach stats to folders too (isDirectory true)', async function() {
    const res:any = await rra.list(root + '/empty', { stats: true, ignoreFolders: false, recursive: false });
    assert.strictEqual(res.length, 1);
    assert.strictEqual(res[0].isDirectory, true);
    assert.ok(res[0].stats.isDirectory(), 'stats must report a directory');
  });

  it('should return an empty string as data for a zero-byte file with readContent', async function() {
    const res:any = await rra.list(root + '/data', { include: ['empty.txt'], readContent: true, recursive: false });
    assert.strictEqual(res.length, 1);
    assert.strictEqual(res[0].data, '', 'empty file must resolve with an empty string, not undefined');
  });

  it('should read file content with a custom encoding (hex)', async function() {
    const res:any = await rra.list(root + '/data', {
      include: ['hello.txt'], readContent: true, encoding: 'hex', recursive: false,
    });
    assert.strictEqual(res[0].data, Buffer.from('hello', 'utf8').toString('hex'), 'hex encoding mismatch');
  });

  it('should read file content with latin1 encoding byte-exactly', async function() {
    const expected = fs.readFileSync(root + '/data/ñandú.txt').toString('latin1');
    const res:any = await rra.list(root + '/data', {
      include: ['ñandú'], readContent: true, encoding: 'latin1', recursive: false,
    });
    assert.strictEqual(res[0].data, expected, 'latin1 must decode raw bytes 1:1');
  });

  it('should never set data on folder items even with readContent true', async function() {
    const res:any = await rra.list(root + '/empty', { readContent: true, ignoreFolders: false, recursive: false });
    assert.strictEqual(res.length, 1);
    assert.strictEqual(res[0].data, undefined, 'folders must not carry content');
  });

  it('should return a controlled IError when the root is an existing file (ENOTDIR)', async function() {
    const res:any = await rra.list(root + '/data/hello.txt');
    assert.ok(res.error, 'listing a file as a directory must resolve with an error object');
    assert.strictEqual(res.error.code, 'ENOTDIR', 'unexpected error code: ' + res.error.code);
    assert.strictEqual(res.path, root + '/data/hello.txt', 'error must carry the queried path');
  });

  it('should never throw for an empty path string (OS-dependent: cwd or ENOENT)', async function() {
    // Behavior is platform-dependent: libuv may resolve '' to the current
    // working directory (listing it) or fail with ENOENT. The module contract
    // is simply: resolve with either a listing or a controlled IError, never
    // reject or throw.
    const res:any = await rra.list('');
    assert.ok(Array.isArray(res) || (res && res.error), 'must resolve with an array or an IError, never throw');
  });

  it('should resolve with realPath-disabled paths exactly as given (relative)', async function() {
    const res:any = await rra.list('./test/__edge__/data',
        { realPath: false, include: ['hello.txt'], recursive: false });
    assert.strictEqual(res.length, 1);
    assert.strictEqual(res[0].path, './test/__edge__/data', 'path must be preserved verbatim');
    assert.ok(!path.isAbsolute(res[0].fullname), 'fullname must stay relative');
  });

  it('should resolve realPath paths to absolute canonical paths', async function() {
    const res:any = await rra.list('./test/__edge__/data', { include: ['hello.txt'], recursive: false });
    assert.strictEqual(res.length, 1);
    assert.ok(path.isAbsolute(res[0].path), 'realPath mode must resolve to an absolute path: ' + res[0].path);
    assert.strictEqual(res[0].path, fs.realpathSync('./test/__edge__/data'), 'resolved path must be the canonical one');
  });

  it('should not filter anything when include/exclude are empty arrays', async function() {
    const res:any = await rra.list(root, { include: [], exclude: [], ignoreFolders: false });
    const withFilters:any = await rra.list(root, { ignoreFolders: false });
    assert.strictEqual(res.length, withFilters.length, 'empty filters must be no-ops');
  });

  it('should return an empty array when include matches nothing', async function() {
    const res:any = await rra.list(root, { include: ['no-such-file-xyz'] });
    assert.ok(Array.isArray(res));
    assert.strictEqual(res.length, 0, 'non-matching include must yield no items');
  });

  it('should return an empty array when exclude matches the root path prefix (everything excluded)', async function() {
    // exclude is a substring match over each item's fullname, which always
    // contains the root path: excluding a root fragment must drop everything
    const res:any = await rra.list(root, { exclude: ['__edge__'] });
    assert.ok(Array.isArray(res));
    assert.strictEqual(res.length, 0, 'excluding a root path fragment must exclude every item');
  });

  it('should prune the whole subtree of an excluded folder (exclude prunes recursion)', async function() {
    const res:any = await rra.list(root, { exclude: ['many'], ignoreFolders: true });
    const names = res.map((i:any) => i.name);
    // only the padded NN numbering of the 'many' folder matches this pattern
    // (the chain's file.txt must not be affected)
    assert.ok(!names.some((n:string) => /^file\d{2}\.txt$/.test(n)), 'items of the excluded folder must be gone');
    assert.ok(names.includes('hello.txt'), 'siblings outside the exclusion must remain');
  });

  it('should keep intermediate folders of an include match in TREE mode', async function() {
    const res:any = await rra.list(root, { mode: rra.TREE, include: ['file.txt'] });
    // only the chain branch can hold 'file.txt'; intermediate dirs with
    // content survive filtering even when their own name does not match
    assert.strictEqual(res.length, 1, 'only the chain branch must survive, got ' + res.length);
    assert.strictEqual(res[0].name, 'chain');
    const files = flatten(res[0].content || []).filter((i:any) => !i.isDirectory);
    assert.strictEqual(files.length, 1);
    assert.strictEqual(files[0].name, 'file.txt');
  });

  it('should remove folders that do not match include in LIST mode', async function() {
    const res:any = await rra.list(root, { include: ['hello.txt'], ignoreFolders: false });
    assert.strictEqual(res.length, 1, 'non-matching folders must not survive LIST filtering');
    assert.strictEqual(res[0].name, 'hello.txt');
  });

  it('should build a nested TREE structure with content arrays and isDirectory flags', async function() {
    const res:any = await rra.list(root + '/data', { mode: rra.TREE, ignoreFolders: false, recursive: true });
    for (const item of res) {
      assert.notStrictEqual(item.isDirectory, undefined, 'isDirectory must be set in TREE mode');
    }
    const archive = res.find((i:any) => i.name === 'archive.tar.gz');
    assert.ok(archive, 'file must be present');
    assert.strictEqual(archive.isDirectory, false);
    assert.strictEqual(archive.content, undefined, 'files must not carry content');
  });

  it('should not descend nor attach content when recursive is false in TREE mode', async function() {
    const res:any = await rra.list(root, { mode: rra.TREE, ignoreFolders: false, recursive: false });
    for (const item of res) {
      assert.strictEqual(item.content, undefined, 'non-recursive TREE must not attach content: ' + item.name);
    }
  });

  it('should invoke progress with a 1-based index and empty the list when every item is removed', async function() {
    let calls = 0;
    const kept = await rra.list(root, function(item: any, index: number) {
      assert.strictEqual(index, calls + 1, 'index must be 1-based and monotonic');
      calls++;
      return true; // remove every item
    });
    assert.ok(calls > 0, 'progress must be invoked');
    assert.ok(Array.isArray(kept));
    assert.strictEqual(kept.length, 0, 'returning true for every item must empty the result');
  });

  it('should remove only items for which progress returns true', async function() {
    const kept:any = await rra.list(root + '/data', function(item: any) {
      // returning true removes the item: drop 'noext' only
      return item.name === 'noext';
    });
    const names = kept.map((i:any) => i.name);
    assert.ok(!names.includes('noext'), 'item removed by progress must be gone');
    assert.ok(names.includes('hello.txt'), 'kept items must remain');
    assert.strictEqual(kept.length, 5, 'exactly one of six files must be removed');
  });

  it('should resolve with independent results for concurrent calls with different options', async function() {
    const [tree, files] = await Promise.all([
      rra.list(root, { mode: rra.TREE, ignoreFolders: false }),
      rra.list(root, { mode: rra.LIST, include: ['hello.txt'] }),
    ]);
    assert.ok(Array.isArray(tree) && Array.isArray(files), 'both calls must resolve');
    // TREE call sees folders; the filtered LIST call sees only one file
    assert.ok((tree as any[]).some((i:any) => i.isDirectory), 'TREE result must contain folders');
    assert.strictEqual((files as any[]).length, 1, 'filtered LIST call must be unaffected');
    assert.strictEqual((files as any[])[0].name, 'hello.txt');
  });

  it('should work through a symlink to a regular file (listed as a file)', async function() {
    const dir = './test/__edge_symfile__';
    try {
      removeTree(dir);
      createDir(dir);
      fs.writeFileSync(dir + '/target.txt', 'link-target');
      fs.symlinkSync('target.txt', dir + '/link.txt');
    } catch (e) {
      // symlink creation may be denied (e.g. Windows without privileges)
      removeTree(dir);
      return;
    }
    try {
      const res:any = await rra.list(dir, { stats: true, recursive: false });
      const link = res.find((i:any) => i.name === 'link.txt');
      assert.ok(link, 'symlinked file must be listed');
      assert.strictEqual(link.isDirectory, false, 'symlink to a file must not be flagged as directory');
      assert.strictEqual(link.stats.size, 'link-target'.length, 'stats must follow the link target');
    } finally {
      removeTree(dir);
    }
  });

  it('should terminate on a symlink cycle between two sibling folders (each file exactly once)', async function() {
    const dir = './test/__edge_loop2__';
    try {
      removeTree(dir);
      createDir(dir + '/a');
      createDir(dir + '/b');
      fs.writeFileSync(dir + '/a/a.txt', 'a');
      fs.writeFileSync(dir + '/b/b.txt', 'b');
      fs.symlinkSync('../b', dir + '/a/tob');
      fs.symlinkSync('../a', dir + '/b/tota');
    } catch (e) {
      // symlink creation may be denied (e.g. Windows without privileges)
      removeTree(dir);
      return;
    }
    try {
      // Without cycle detection this recursion never terminates
      const res:any = await rra.list(dir, { recursive: true });
      assert.ok(Array.isArray(res), 'list must resolve with an array');
      const aFiles = res.filter((i:any) => i.name === 'a.txt');
      const bFiles = res.filter((i:any) => i.name === 'b.txt');
      assert.strictEqual(aFiles.length, 1, 'a.txt must appear exactly once');
      assert.strictEqual(bFiles.length, 1, 'b.txt must appear exactly once');
    } finally {
      removeTree(dir);
    }
  });

  // chmod-based access denial is meaningless on Windows
  const posixTest = process.platform === 'win32' ? it.skip : it;
  posixTest('should surface a per-file read error (EACCES) keeping siblings', async function() {
    const dir = './test/__edge_unreadable__';
    createDir(dir);
    fs.writeFileSync(dir + '/secret.txt', 'shh');
    fs.writeFileSync(dir + '/open.txt', 'open');
    fs.chmodSync(dir + '/secret.txt', 0o000);
    try {
      const res:any = await rra.list(dir, { readContent: true, encoding: 'utf8' });
      const errored = res.find((i:any) => i.error);
      const open = res.find((i:any) => i.name === 'open.txt');
      assert.ok(errored, 'unreadable file must be reported with an error');
      assert.strictEqual(errored.name, 'secret.txt');
      assert.strictEqual(errored.error.code, 'EACCES', 'unexpected error code');
      assert.ok(open, 'readable siblings must still be listed');
      assert.strictEqual(open.data, 'open', 'sibling content must be readable');
    } finally {
      fs.chmodSync(dir + '/secret.txt', 0o644);
      removeTree(dir);
    }
  });

  // chmod-based access denial is meaningless on Windows
  posixTest('should surface an unreadable folder (EACCES) keeping the listing', async function() {
    const dir = './test/__edge_locked__';
    createDir(dir + '/locked');
    fs.writeFileSync(dir + '/locked/inside.txt', 'x');
    fs.writeFileSync(dir + '/visible.txt', 'v');
    fs.chmodSync(dir + '/locked', 0o000);
    try {
      const res:any = await rra.list(dir, { recursive: true });
      const errored = res.find((i:any) => i.error);
      assert.ok(errored, 'unreadable folder must be reported with an error');
      assert.strictEqual(errored.name, 'locked');
      assert.ok(res.some((i:any) => i.name === 'visible.txt'), 'sibling files must survive the locked subtree');
    } finally {
      fs.chmodSync(dir + '/locked', 0o755);
      removeTree(dir);
    }
  });

  posixTest('should keep the descent IError as folder content in TREE mode', async function() {
    const dir = './test/__edge_treeerr__';
    createDir(dir + '/locked');
    fs.writeFileSync(dir + '/locked/inside.txt', 'x');
    fs.writeFileSync(dir + '/visible.txt', 'v');
    fs.chmodSync(dir + '/locked', 0o000);
    try {
      const res:any = await rra.list(dir, { mode: rra.TREE, recursive: true });
      const locked = res.find((i:any) => i.name === 'locked');
      assert.ok(locked, 'the failed folder must stay in the tree');
      // non-array descent results are kept as-is: content holds the IError
      assert.ok(locked.content && !Array.isArray(locked.content),
          'content must be the IError object, not an array');
      assert.strictEqual(locked.content.error.code, 'EACCES', 'unexpected nested error code');
      assert.ok(res.some((i:any) => i.name === 'visible.txt'), 'sibling files must survive');
    } finally {
      fs.chmodSync(dir + '/locked', 0o755);
      removeTree(dir);
    }
  });
});

describe('edge cases: file types, extensions and include/exclude filtering', function() {
  const root = './test/__filter__';

  /**
   * Sorted array of item names, for order-independent comparisons.
   * @param items result items of a list() call
   * @returns sorted list of the item names
   */
  const names = (items: Array<{ name: string }>): string[] =>
    items.map((i) => i.name).sort();

  beforeAll(function() {
    // Rich fixture with a wide variety of file types/extensions
    removeTree(root);
    writeFile(root + '/docs/readme.md', 'md');
    writeFile(root + '/docs/guide.txt', 'txt');
    writeFile(root + '/docs/CHANGELOG.MD', 'upper-case ext');
    writeFile(root + '/src/index.js', 'js');
    writeFile(root + '/src/app.ts', 'ts');
    writeFile(root + '/src/types.d.ts', 'dts');
    writeFile(root + '/src/main.JS', 'upper-case js');
    writeFile(root + '/assets/logo.png', 'png');
    writeFile(root + '/assets/photo.JPG', 'upper jpg');
    writeFile(root + '/assets/bundle.min.js', 'minified js');
    writeFile(root + '/config/settings.json', 'json');
    writeFile(root + '/config/data.tmp', 'tmp');
    writeFile(root + '/config/temp.tmp', 'tmp');
    writeFile(root + '/archive.tar.gz', 'gz');
    writeFile(root + '/.gitignore', 'ignore');
    writeFile(root + '/script.sh', 'sh');
    writeFile(root + '/noext', 'plain');
    writeFile(root + '/metadata.txt', 'txt');
  });

  afterAll(function() {
    removeTree(root);
  });

  it('should list all 18 fixture files unfiltered (baseline)', async function() {
    const res:any = await rra.list(root);
    assert.ok(Array.isArray(res), 'baseline must resolve with an array');
    assert.strictEqual(res.length, 18, 'expected 18 files, got ' + res.length);
  });

  it('should map title/extension correctly across many file types (extensions: true)', async function() {
    const res:any = await rra.list(root, { extensions: true });
    const byName = new Map<string, any>(res.map((i:any) => [i.name, i] as [string, any]));
    const expected:Record<string, [string, string]> = {
      // [title, extension]: only the LAST dot starts the extension
      'archive.tar.gz': ['archive.tar', '.gz'],
      'types.d.ts': ['types.d', '.ts'],
      'bundle.min.js': ['bundle.min', '.js'],
      // extensions are always lowercased in the extension field
      'main.JS': ['main', '.js'],
      'CHANGELOG.MD': ['CHANGELOG', '.md'],
      'photo.JPG': ['photo', '.jpg'],
      // dotfiles have no extension: extname() is empty, the whole name is the title
      '.gitignore': ['.gitignore', ''],
      'noext': ['noext', ''],
    };
    for (const [name, [title, extension]] of Object.entries(expected)) {
      const item = byName.get(name);
      assert.ok(item, 'fixture item must exist: ' + name);
      assert.strictEqual(item.title, title, 'unexpected title for ' + name);
      assert.strictEqual(item.extension, extension, 'unexpected extension for ' + name);
    }
  });

  describe('include', function() {
    it('should include items whose path contains the extension substring (.js)', async function() {
      // case-sensitive: main.JS does NOT contain lowercase '.js'.
      // NOTE: matching is a plain substring test, so '.json' files match too
      // (settings.json contains '.js' inside '.json')
      const res:any = await rra.list(root, { include: ['.js'] });
      assert.deepStrictEqual(names(res), ['bundle.min.js', 'index.js', 'settings.json']);
    });

    it('should include items matching several extensions at once (OR semantics)', async function() {
      const res:any = await rra.list(root, { include: ['.ts'] });
      assert.deepStrictEqual(names(res), ['app.ts', 'types.d.ts']);
    });

    it('should match include strings as substrings anywhere in the fullname', async function() {
      // 'data' matches config/data.tmp AND the unrelated metadata.txt
      const res:any = await rra.list(root, { include: ['data'] });
      assert.deepStrictEqual(names(res), ['data.tmp', 'metadata.txt']);
    });

    it('should be case-sensitive on extension strings', async function() {
      const res:any = await rra.list(root, { include: ['.TXT'] });
      assert.strictEqual(res.length, 0, '.TXT must not match lowercase .txt files');
      const res2:any = await rra.list(root, { include: ['.txt'] });
      assert.deepStrictEqual(names(res2), ['guide.txt', 'metadata.txt']);
    });

    it('should keep the whole subtree of a matched folder (children paths contain the folder name)', async function() {
      const res:any = await rra.list(root, { include: ['docs'] });
      assert.deepStrictEqual(names(res), ['CHANGELOG.MD', 'guide.txt', 'readme.md']);
    });

    it('should OR several include values together', async function() {
      const res:any = await rra.list(root, { include: ['.png', '.JPG'] });
      assert.deepStrictEqual(names(res), ['logo.png', 'photo.JPG']);
    });

    it('should return nothing when no path matches the include array', async function() {
      const res:any = await rra.list(root, { include: ['.xyz', '.nope'] });
      assert.ok(Array.isArray(res));
      assert.strictEqual(res.length, 0);
    });

    it('should filter folders and children independently in LIST mode (ignoreFolders false)', async function() {
      // the 'assets' folder itself matches, so it survives too (LIST mode
      // applies the rules to directories and files independently; with
      // recursive:false children are never read, so only the folder appears)
      const res:any = await rra.list(root, { include: ['assets'], ignoreFolders: false });
      assert.deepStrictEqual(names(res), ['assets', 'bundle.min.js', 'logo.png', 'photo.JPG']);
      const nonRecursive:any = await rra.list(root, { include: ['assets'], ignoreFolders: false, recursive: false });
      assert.deepStrictEqual(names(nonRecursive), ['assets'], 'no children are read with recursive:false');
    });
  });

  describe('exclude', function() {
    it('should exclude every item whose path contains an excluded extension (.tmp)', async function() {
      const res:any = await rra.list(root, { exclude: ['.tmp'] });
      const left = names(res);
      assert.ok(!left.includes('data.tmp') && !left.includes('temp.tmp'), 'tmp files must be gone');
      assert.strictEqual(res.length, 16, 'the other 16 files must remain');
    });

    it('should be case-sensitive on exclude strings', async function() {
      const res:any = await rra.list(root, { exclude: ['.TXT'] });
      assert.strictEqual(res.length, 18, '.TXT must not exclude lowercase .txt files');
    });

    it('should prune the whole subtree of an excluded folder', async function() {
      const res:any = await rra.list(root, { exclude: ['assets'] });
      const left = names(res);
      assert.ok(!left.includes('logo.png') && !left.includes('photo.JPG') &&
        !left.includes('bundle.min.js'), 'all assets subtree items must be gone');
      assert.strictEqual(res.length, 15, 'the other 15 files must remain');
    });

    it('should apply several exclude values together', async function() {
      const res:any = await rra.list(root, { exclude: ['assets', '.tmp'] });
      assert.strictEqual(res.length, 13, '18 - 3 (assets) - 2 (tmp) = 13');
      const left = names(res);
      assert.ok(left.includes('index.js'), 'src files must remain');
    });

    it('should let exclude win when an item matches both include and exclude', async function() {
      // documented common ground: exclusion rules are applied first
      // ('.js' also matches settings.json via the '.json' substring)
      const res:any = await rra.list(root, { include: ['.js'], exclude: ['index'] });
      assert.deepStrictEqual(names(res), ['bundle.min.js', 'settings.json']);
    });

    it('should return nothing in LIST mode when every matching item is also excluded', async function() {
      const res:any = await rra.list(root, { include: ['tmp'], exclude: ['.tmp'] });
      assert.ok(Array.isArray(res));
      assert.strictEqual(res.length, 0, 'items matching both filters must be excluded');
    });

    it('should exclude a parent folder even if its children match include (TREE)', async function() {
      // documented TREE rule: exclusion of the parent has precedence over
      // remaining of the child
      const res:any = await rra.list(root, {
        mode: rra.TREE, include: ['.tmp'], exclude: ['config'],
      });
      assert.ok(Array.isArray(res));
      assert.strictEqual(res.length, 0, 'the excluded config branch must not appear');
    });

    it('should drop a parent folder in TREE mode when none of its children match include', async function() {
      // documented TREE rule: child inclusion has precedence over parent
      // rejection, so only the branch holding matching items survives
      const res:any = await rra.list(root, { mode: rra.TREE, include: ['.tmp'] });
      assert.strictEqual(res.length, 1, 'only the config branch must survive');
      assert.strictEqual(res[0].name, 'config');
      assert.deepStrictEqual(names(res[0].content || []), ['data.tmp', 'temp.tmp']);
    });

    it('should combine include and exclude in TREE mode keeping only non-excluded matches', async function() {
      const res:any = await rra.list(root, {
        mode: rra.TREE, include: ['.js'], exclude: ['src'],
      });
      // index.js lives in src (excluded parent wins); assets keeps
      // bundle.min.js and config keeps settings.json ('.json' ~ '.js')
      assert.deepStrictEqual(names(res), ['assets', 'config']);
      const byName = new Map<string, any>(res.map((i:any) => [i.name, i] as [string, any]));
      assert.deepStrictEqual(names(byName.get('assets').content || []), ['bundle.min.js']);
      assert.deepStrictEqual(names(byName.get('config').content || []), ['settings.json']);
    });
  });
});

describe('edge cases: exported helpers', function() {
  const file = './test/test/folder1/file1.TXT';

  it('stat() should resolve with a Stats object for a directory', async function() {
    createDir('./test/test/folder1');
    const stats = await rra.stat(Buffer.from('./test/test/folder1'));
    assert.ok(stats instanceof fs.Stats, 'stat must resolve with fs.Stats');
    assert.strictEqual(stats.isDirectory(), true, 'stat must report directories');
  });

  it('readFile() should honor an explicit encoding argument', async function() {
    const data = await rra.readFile(Buffer.from(file), 'hex');
    assert.strictEqual(data, Buffer.from('some', 'utf8').toString('hex'), 'hex encoding mismatch');
  });

  it('readFile() should reject with the raw fs error for a missing file', async function() {
    await assert.rejects(
        () => rra.readFile(Buffer.from('./test/test/definitely-missing-file')),
        (err:any) => err.code === 'ENOENT',
    );
  });
});
