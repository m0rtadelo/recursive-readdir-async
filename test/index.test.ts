import assert from 'assert';
import fs from 'fs';
import path from 'path';
import * as rra from '../src/index';

function createDir(route:string) {
  fs.mkdirSync(route, { recursive: true });
}
// UT testing
// macOS cannot create filenames containing invalid UTF-8 bytes (Node's fs API
// requires valid UTF-8 there and throws EILSEQ), so the invalid-filename fixture
// is only available on platforms that tolerate arbitrary bytes (Linux).
const invalidNamesSupported = process.platform !== 'darwin';

describe('load', function() {
  // Creating test structure
  const root_path = Buffer.from('./test');
  const path_sep = Buffer.from('/');
  if (invalidNamesSupported) {
    const fname = Buffer.from('842E747874',"hex");
    const fullpath_buf = Buffer.concat([root_path, path_sep, fname]);
    fs.writeFileSync(fullpath_buf ,"invalidFilename");
  }

  try {
    fs.rmSync('./test/test/', { recursive: true, force: true });
  } catch (err) {
    // ignore
  }
  createDir('./test/test/');
  createDir('./test/test/folder1/');
  createDir('./test/test/folder1/subfolder1/');
  createDir('./test/test/folder1/subfolder1/subsubf1/');
  createDir('./test/test/folder2/');
  createDir('./test/test/folder2/subfolder2/');
  createDir('./test/test/folder3/');
  fs.writeFileSync('./test/test/folder1/file1.TXT', 'some');
  fs.writeFileSync('./test/test/folder1/subfolder1/subsubf1/subfile1.txt', 'something');
  fs.writeFileSync('./test/test/folder3/file3.txt', 'some');
  fs.writeFileSync('./test/test/folder3/noext', '1234');

  it('should load on require', function() {
    assert.notEqual(rra, undefined, 'module not loaded');
  });
  it('should return an object', function() {
    assert.equal(typeof rra, 'object', 'not returns a object, returns ' + typeof rra);
  });
  it('should return an object (Promise) when ok', function() {
    const prom:any = rra.list('.');
    assert.equal(Promise.resolve(prom), prom, 'not returns a promise.');
  });
  it('should return an object (Promise) when ko', function() {
    const prom:any = rra.list('....../0/0...#@');
    assert.equal(Promise.resolve(prom), prom, 'not returns a promise.');
  });
  it('should load without options (with callback)', async function() {
    let cb = false;
    await rra.list('./test/test/folder1/', function() {
      cb = true;
    });
    assert.equal(cb, true, 'not loads supressing options.');
  });
});

describe('usage', function() {
  it('checking defaults', async function() {
    let isOK = true;
    const prom:any = await rra.list('./test/test/');
    for (let i=0; i<prom.length; i++) {
      if (prom[0].deep || prom[0].stats || prom[0].data || prom[0].extension || prom[0].fullname.indexOf('/') == -1) {
        isOK = false;
      } else if (!(prom[0].name && prom[0].path && prom[0].fullname && prom[0].isDirectory != undefined)) {
        isOK = false;
      };
    }
    assert.equal(isOK, true, prom[0]);
  });
  it('should return an array of 4 items (only files)', async function() {
    const prom:any = await rra.list('./test/test/');
    assert.equal(prom.length, 4, 'returns ' + prom.length);
  });
  let options:any = {
    ignoreFolders: false,
    extensions: true,
  };
  it('should return an array of 10 items (files and folders)', async function() {
    options = {
      ignoreFolders: false,
      extensions: true,
    };
    const prom:any = await rra.list('./test/test/', options);
    assert.equal(prom.length, 10, 'returns ' + prom.length);
  });
  it('should return an array of 3 items (folders)', async function() {
    options = {
      ignoreFolders: false,
      recursive: false,
    };
    const prom:any = await rra.list('./test/test/', options);
    assert.equal(prom.length, 3, 'returns ' + prom.length);
  });
  it('should return an array of 0 items (empty folders LIST)', async function() {
    options = {
      ignoreFolders: true,
      recursive: true,
    };
    const prom:any = await rra.list('./test/test/folder2/', options);
    assert.equal(prom.length, 0, 'returns ' + prom.length);
  });
  it('should return an array of 0 items (empty folders TREE)', async function() {
    options = {
      mode: rra.TREE,
    };
    const prom:any = await rra.list('./test/test/folder2/', options);
    assert.equal(prom.length, 0, 'returns ' + prom.length);
  });
  it('should delete files with 4 bytes (remains subfile1.txt)', async function() {
    options = {
      mode: rra.LIST,
      recursive: true,
      ignoreFolders: true,
      stats: true,
    };
    const prom:any = await rra.list('./test/test/', options, function(file: rra.IFile) {
      if (file.stats?.size === 4) {
        return true;
      }
    });
    let result = false;
    if (prom[0].name == 'subfile1.txt' && prom.length == 1) {
      result = true;
    };
    assert.equal(result, true, 'returns ' + prom[0].name);
    assert.equal(prom.length, 1, 'unexpected length');
  });
  it('should trigger function 10 times', async function() {
    options = {
      mode: rra.LIST,
      recursive: true,
      ignoreFolders: false,
      stats: false,
    };
    let counter = 0;
    const prom:any = await rra.list('./test/test/', options, function() {
      counter++;
    });
    assert.equal(counter, 10, 'returns ' + prom.length);
  });
  it('should ignore folder2 structure', async function() {
    options = {
      mode: rra.TREE,
      recursive: true,
      ignoreFolders: true,
      stats: false,
      deep: true,
      extensions: true,
    };
    const prom:any = await rra.list('./test/test/', options);
    assert.equal(prom.length, 2, 'returns ' + prom.length);
  });
  it('should return deep & lowercase extensions properly', async function() {
    let isOK = true;
    options = {
      mode: rra.LIST,
      recursive: true,
      ignoreFolders: true,
      stats: false,
      deep: true,
      extensions: true,
    };
    const prom:any = await rra.list('./test/test/', options);
    for (let i = 0; i < prom.length; i++) {
      if ((prom[i].extension != '.txt' && prom[i].title !== 'noext') || isNaN(prom[i].deep)) {
        isOK = false;
      };
      if (prom[i].name == 'file1.TXT' && prom[i].deep != 1) {
        isOK = false;
      };
      if (prom[i].name == 'subfile1.txt' && prom[i].deep != 3) {
        isOK = false;
      };
    }
    assert.equal(isOK, true, 'something went wrong');
  });
  it('should not return keys (deep, extension,... ) if not set', async function() {
    const prom:any = await rra.list('./test/test/');
    let isOK = true;
    if (prom[0].hasOwnProperty('stats') || prom[0].hasOwnProperty('deep') || prom[0].hasOwnProperty('extension') || prom[0].hasOwnProperty('data')) {
      isOK = false;
    };
    assert.equal(isOK, true, 'something wrong');
  });
  it('should not normalize and set realPath', async function() {
    const prom = await rra.list('.\\test\\test\\', { realPath: false, normalizePath: false });
    // As we pass in a 'Windows' path in this test, we can expect quite different behaviour on different platforms:
    if (path.sep === '\\') {
      // Windows et al
      assert.ok(prom[0].path.startsWith('.\\test\\test\\folder1'), 'Backslashed paths should work in Windows: ' + prom[0].path);
    } else {
      assert.ok((prom as rra.IError).error.code == 'ENOENT', 'Backslashed paths are only supported on Windows platforms.');
    }
  });
  it('should normalize Windows paths on all platforms by default', async function() {
    const prom:rra.IFile[]|rra.IFolder[] = await rra.list('.\\test\\test\\', { 'realPath': false });
    assert.ok(prom.some((p:rra.IFile|rra.IFolder) => p.path.startsWith('./test/test/folder1')), 'Backslashed paths should be normalized by default on any platform: ' + prom[0].path);
  });
  it('should include only paths that exists in settings.include', async function() {
    const prom:any = await rra.list('./test/test', { 'mode': rra.TREE, 'ignoreFolders': false, 'include': ['/subfolder2'] });
    let isOK = false;
    if (prom.length == 1 && prom[0].fullname.indexOf('/test/test/folder2') > -1) {
      isOK = true;
    };
    assert.equal(isOK, true, 'path folder2 must be included' + (prom.length ? prom[0].fullname : ''));
    assert.strictEqual(prom[0].content.length, 1, 'path folder2 must include subfolder content');
    assert.ok(prom[0].content[0].fullname.indexOf('/subfolder2') > 7, 'path folder2 must include subfolder2 in its tree');
  });
  it('should exclude paths that exists in settings.exclude', async function() {
    const prom:any = await rra.list('./test/test/', { 'exclude': ['subfolder2', 'folder3'], 'mode': rra.TREE });
    let isOK = false;
    if (prom.length == 1 && prom[0].fullname.indexOf('/test/test/folder1') > -1) {
      isOK = true;
    };
    assert.equal(isOK, true, 'path folder2 must be excluded' + (prom.length ? prom[0].fullname : ''));
  });
  it('should include file data if readContent is true', async function() {
    const prom:any = await rra.list('./test/test/', { 'readContent': true, 'mode': rra.LIST });
    assert.notEqual(prom[0].data, undefined, 'data unavailable');
    assert.notEqual(prom[1].data, undefined, 'data unavailable');
  });
  it('should return data in base64 format by default', async function() {
    const prom:any = await rra.list('./test/test/folder1/subfolder1/subsubf1/', { 'include': ['subfile1.txt'], 'readContent': true, 'mode': rra.LIST, 'recursive': false });
    assert.equal(prom.length, 1, 'error with include option');
    assert.equal(prom[0].data, 'c29tZXRoaW5n', 'unexpected base64 data: "' + prom[0].data + '"');
  });
  it('should return data in utf8 format if defined in options', async function() {
    const prom:any = await rra.list('./test/test/folder1/subfolder1/subsubf1/', { 'include': ['subfile1.txt'], 'readContent': true, 'mode': rra.LIST, 'recursive': false, 'encoding': 'utf8' });
    assert.equal(prom.length, 1, 'error with include option');
    assert.equal(prom[0].data, 'something', 'unexpected utf8 data: "' + prom[0].data + '"');
  });
  it('should return default encode if undefined in options', async function() {
    const prom:any = await rra.list('./test/test/folder1/subfolder1/subsubf1/', { 'include': ['subfile1.txt'], 'readContent': true, 'mode': rra.LIST, 'recursive': false, 'encoding': undefined });
    assert.equal(prom.length, 1, 'error with include option');
    assert.equal(prom[0].data, 'c29tZXRoaW5n', 'unexpected unencoded data: "' + prom[0].data + '"');
  });
  it('should return base64 data if undefined in parameter', async function() {
    const prom:any = await rra.readFile(Buffer.from('./test/test/folder1/subfolder1/subsubf1/subfile1.txt'));
    assert.equal(prom, 'c29tZXRoaW5n', 'unexpected response data: "' + prom[0].data + '"');
  });
  it('should return title and extension as expected', async function() {
    const prom:any = await rra.list('./test/test/folder1/subfolder1/subsubf1/', { 'mode': rra.LIST, 'include': ['subfile1.txt'], 'extensions': true });
    const prom2:any = await rra.list('./test/test/folder3', { mode: rra.LIST, include: ['noext'], extensions: true });
    assert.equal(prom[0].title, 'subfile1');
    assert.equal(prom[0].extension, '.txt');
    assert.equal(prom2[0].title, 'noext');
    assert.equal(prom2[0].extension, '');
  });
});

describe('bugfix check', function() {
  it('should return data when readContent are the only active option', async function() {
    const prom:any = await rra.list('./test/test/folder1/',
        { 'readContent': true, 'ignoreFolders': false, 'stats': false, 'recursive': false });
    assert.notEqual(prom[0].data, undefined, 'data expected');
    assert.equal(prom[0].stats, undefined, 'stats unexpected');
  });
  it('should return subfolders when ignoreFolders are set to false', async function() {
    const prom:any = await rra.list('./test/test/folder1/',
        { 'readContent': false, 'ignoreFolders': false, 'stats': false, 'recursive': false });
    assert.notEqual(prom[0].name, undefined, 'data expected');
    assert.equal(prom[0].specs, undefined, 'specs unexpected');
    assert.equal(prom.length, 2, 'should return 2 items');
  });
  it('should add extension field in files and folders and add isDirectory if ignoreFolders is false', async function() {
    let counter=0;
    const prom:any = await rra.list('./test/test/folder1/',
        { 'readContent': false, 'ignoreFolders': false, 'extensions': true, 'recursive': false });
    for (let i=0; i<prom.length; i++) {
      if (prom[i].isDirectory && prom[i].extension != undefined) {
        counter++;
      };
      if (!prom[i].isDirectory && prom[i].extension != undefined) {
        counter++;
      };
    }
    assert.equal(counter, 2, 'extension unexpected');
    assert.equal(prom.length, 2, 'should return 2 items');
  });
  it('should add isDirectory field for mode TREE', async function() {
    const prom:any = await rra.list('./test/test/folder1/',
        { 'readContent': false, 'ignoreFolders': true, 'stats': false, 'recursive': false, 'mode': rra.TREE });
    assert.notEqual(prom[0].isDirectory, undefined, 'isDirectory expected');
  });
  it('should not add isDirectory field for non spec-required options', async function() {
    const prom:any = await rra.list('./test/test/folder1/',
        { 'readContent': false, 'ignoreFolders': true, 'stats': false, 'recursive': false, 'mode': rra.LIST });
    assert.equal(prom[0].isDirectory, undefined, 'isDirectory unexpected');
  });
  it('should include only paths that exists in settings.include (with array)', async function() {
    const prom:any = await rra.list('./test/test', { 'mode': rra.TREE, 'ignoreFolders': false, 'include': ['/subfolder2', '/subsub'] });
    let isOK = false;
    if (prom.length == 2 && prom[1].fullname.indexOf('/test/test/folder2') > -1 && prom[0].content[0].content[0].fullname.indexOf('/test/folder1/subfolder1/subsubf1') > -1) {
      isOK = true;
    };
    assert.equal(isOK, true, 'path folder2 & folder 1 must be included' + (prom.length ? prom[0].fullname : ''));
    assert.strictEqual(prom[1].content.length, 1, 'path folder2 must include subfolder content');
    assert.ok(prom[1].content[0].fullname.indexOf('/subfolder2') > 7, 'path folder2 must include subfolder2 in its tree');
  });
});

describe('error control', function() {
  it('controlled error for list (must be quiet and return error into object)', async function() {
    let isOk = false;
    try {
      const res = await rra.list('./test/test/inexistent.file');
      if (res.error) {
        isOk = true;
      };
    } catch (error) {
      isOk = false;
    }
    assert.equal(isOk, true, 'unexpected behavior (error or no json with error)');
  });
  it('controlled error for stat (must throw error)', async function() {
    let isOk = false;
    try {
      await rra.stat(Buffer.from('./test/test/inexistent.file'));
    } catch (error) {
      isOk = true;
    }
    assert.equal(isOk, true, 'unexpected behavior (no error)');
  });
  it('controlled error for readFile (must throw error)', async function() {
    let isOk = false;
    try {
      await rra.readFile(Buffer.from('./test/test/inexistent.file'));
    } catch (error) {
      isOk = true;
    }
    assert.equal(isOk, true, 'unexpected behavior (no error)');
  });

  it('controlled error for exceptions - part 1: subtree fatality', async function() {
    let isOk = false;
    try {
      const res = await rra.list('./test/test', function progressUserCallback(obj:any) {
        if (obj.name === 'noext') throw new Error('boom!');
      });
      const theError = res.filter((item:any) => item.error)
      if (!res.error && theError[0].name === 'noext' && theError.length === 1 && res.length > 1 ) {
        isOk = true;
      };
      assert.equal(isOk, true, 'unexpected behavior (no json with error)');
    } catch (error) {
      isOk = false;
    }
    assert.equal(isOk, true, 'unexpected behavior (error or no json with error)');
  });

  // complete the previous test for the root entry: regression test: previously rra
  // would pass this exception through to the caller.
  it('controlled error for exceptions - part 2: root fatality', async function() {
    let isOk = false;
    try {
      const res = await rra.list('./test', function progressUserCallback() {
        // fake failure.
        throw new Error('boom!');
      });
      if (res[0].error) {
        isOk = true;
      };
      assert.equal(isOk, true, 'unexpected behavior (no json with error)');
    } catch (error) {
      isOk = false;
    }
    assert.equal(isOk, true, 'unexpected behavior (error or no json with error)');
  });

  it('should allow to use custom property as expected in files and folders', async () => {
    let result = true;
    const res = await rra.list(
        './test',
        { ignoreFolders: false },
        function progress(obj: any, curent: number, total: number) {
          obj.custom = { 'key': 'value' };
        },
    );
    res.forEach((item: rra.IFile | rra.IFolder) => {
      if (item.custom?.key !== 'value') {
        result = false;
      }
    });
    assert.equal(result, true, 'no custom property detected!');
  });

  it('should preserve backslashes in POSIX paths (regression #41)', async () => {
    // backslash is not a valid filename character on Windows
    if (process.platform === 'win32') {
      return;
    }
    const dir = './test/backslash-dir';
    fs.mkdirSync(dir + '/we\\ird', { recursive: true });
    fs.writeFileSync(dir + '/we\\ird/inner.txt', 'x');
    try {
      const prom:any = await rra.list(dir, { recursive: true });
      // before the fix the folder path got corrupted (we\ird -> we/ird),
      // recursion failed with ENOENT and its content was lost
      const inner = prom.find((item:any) => item.name === 'inner.txt');
      assert.ok(inner, 'content of a folder with a backslash in its name must be listed');
      const errored = prom.find((item:any) => item.error);
      assert.equal(errored, undefined, 'no error must be reported for backslash paths');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('should keep concurrent list() calls isolated (regression #42)', async () => {
    // option state used to live in a module-level global (pathSimbol), shared
    // between calls: run two concurrent traversals with different
    // normalizePath options and ensure each completes correctly and
    // independently (on POSIX both must yield the same item set)
    const [normalized, raw] = await Promise.all([
      rra.list('./test/test', { normalizePath: true }),
      rra.list('./test/test', { normalizePath: false }),
    ]);
    assert.ok(Array.isArray(normalized) && Array.isArray(raw), 'both calls must resolve with arrays');
    assert.equal((normalized as rra.IError[]).filter((i:any) => i.error).length, 0, 'no errors in normalized call');
    assert.equal((raw as rra.IError[]).filter((i:any) => i.error).length, 0, 'no errors in raw call');
    const items = (arr:rra.IFile[]|rra.IFolder[]) =>
      (arr as any[]).map((i) => `${i.name}|${i.isFolder}`).sort().join(',');
    assert.equal(items(normalized), items(raw), 'both calls must see the same item set');
  });

  it('should report monotonic index/total to the progress callback (regression #39)', async () => {
    const seen:Array<[number, number]> = [];
    await rra.list('./test/test', {
      mode: rra.LIST, recursive: true, ignoreFolders: false,
    }, (_item:any, index:number, total:number) => {
      seen.push([index, total]);
    });
    assert.ok(seen.length > 0, 'progress callback must be invoked');
    seen.forEach(([index, total], pos) => {
      // index is a 1-based strictly monotonic counter over the whole traversal
      assert.equal(index, pos + 1, 'index must increase by one on each call');
      // total (discovered so far) is monotonic and always >= processed so far
      assert.ok(total >= index, 'total must be >= index');
      if (pos > 0) {
        assert.ok(total >= seen[pos - 1][1], 'total must be monotonic');
      }
    });
  });

  it('should not hang on symlink loops (regression #37)', async () => {
    const dir = './test/test/loopdir';
    fs.mkdirSync(dir + '/inner', { recursive: true });
    fs.writeFileSync(dir + '/inner/file.txt', 'x');
    try {
      // symlink pointing to an ancestor directory (target is relative to the
      // link's own directory: inner/.. == the listed root)
      fs.symlinkSync('..', dir + '/inner/back');
    } catch (e) {
      // symlink creation may be denied (e.g. Windows without privileges)
      fs.rmSync(dir, { recursive: true, force: true });
      return;
    }
    try {
      // Without cycle detection this call never resolves (infinite recursion)
      const result:any = await rra.list(dir, { recursive: true });
      assert.ok(Array.isArray(result), 'list must resolve with an array');
      // the loop must not duplicate the traversal: each real file appears once
      const fileEntries = result.filter((item:any) => item.name === 'file.txt');
      assert.equal(fileEntries.length, 1, 'file must appear exactly once (no loop duplication)');
      // the looped symlink folder is empty after skipping descent and gets ignored
      const loopEntries = result.filter((item:any) => item.name === 'back');
      assert.equal(loopEntries.length, 0, 'looped folder must not be expanded');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('should surface nested read errors in LIST mode (regression #38)', async () => {
    // chmod-based access denial does not work on Windows
    if (process.platform === 'win32') {
      return;
    }
    const locked = './test/test/folder1/locked';
    fs.mkdirSync(locked, { recursive: true });
    fs.writeFileSync(locked + '/inside.txt', 'x');
    fs.chmodSync(locked, 0o000);
    try {
      const prom:any = await rra.list('./test/test/folder1', { recursive: true });
      const errored = prom.find((item:any) => item.error);
      assert.ok(errored, 'nested read error must be surfaced on the folder item');
      assert.equal(errored.name, 'locked');
      // item.error holds the IError object: { error: <raw error>, path: <folder path> }
      assert.equal(errored.error.error.code, 'EACCES');
      assert.ok(String(errored.error.path).endsWith('locked'));
      // sibling content must still be listed normally
      assert.ok(prom.some((item:any) => item.name === 'file1.TXT'), 'sibling files must still be listed');
    } finally {
      fs.chmodSync(locked, 0o755);
      fs.rmSync(locked, { recursive: true, force: true });
    }
  });

  // Skipped on macOS: the fixture file cannot be created there (see above)
  (invalidNamesSupported ? it : it.skip)('should read invalid filenames (buffer used)', async () => {
    const list = await rra.list('./test', { readContent: true, encoding: 'utf8' });
    const invalidItem = list.find((item:any) => item.data === 'invalidFilename');
    assert.equal(invalidItem !== undefined, true, 'unable to read incorrect filenames');
  });
});
