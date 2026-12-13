import assert from 'assert';
// Fixture setup/teardown must bypass the module mock (the __esModule mock has
// no default export), so the real fs is required directly
const fs = jest.requireActual('fs');
import * as rra from '../src/index';

// The win32 branch of myReaddir (normalizing the resolved path back to forward
// slashes) can only be exercised while the process reports platform 'win32',
// so this suite fakes both the platform and a windows-style realpath result:
// - fs.promises.realpath (used by the root seed and the cycle detection) is
//   forced to fail, which routes every descent through the realpath CALLBACK
//   branch of myReaddir, the only place where resolved paths get normalized;
// - the fs.realpath callback resolves with backslash-separated paths, exactly
//   like a windows resolution result: a traversal that does NOT normalize them
//   back cannot readdir() such paths on a POSIX host (ENOENT).
jest.mock('fs', () => {
  const origin = jest.requireActual('fs');
  return {
    __esModule: true,
    ...origin,
    realpath: (p: any, cb: any) => {
      origin.realpath(p, (err: any, resolved: string) => {
        if (err) {
          cb(err);
          return;
        }
        cb(null, resolved.replace(/\//g, '\\'));
      });
    },
    promises: {
      ...origin.promises,
      realpath: async (p: any) => {
        throw new Error('boom');
      },
    },
  };
});

describe('win32 normalization of resolved paths', function() {
  const root = './test/__win32__';
  const originalPlatform = process.platform;

  /**
   * Runs the given async test body while the process temporarily reports
   * platform 'win32' (restored afterwards, even on failure).
   * @param fn async test body to run under the fake platform
   * @returns void
   */
  async function asWin32(fn: () => Promise<void>): Promise<void> {
    Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
    try {
      await fn();
    } finally {
      Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true });
    }
  }

  beforeAll(function() {
    fs.mkdirSync(root + '/sub', { recursive: true });
    fs.writeFileSync(root + '/a.txt', 'a');
    fs.writeFileSync(root + '/b.js', 'b');
    fs.writeFileSync(root + '/sub/c.dat', 'c');
  });

  afterAll(function() {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('should normalize backslash-resolved paths before reading them (win32 + normalizePath)', async function() {
    await asWin32(async () => {
      const res:any = await rra.list(root);
      // Every resolution comes back with backslashes from the mocked realpath:
      // if the traversal did not normalize them (line under test), the reads
      // would fail with ENOENT and folders would carry errors instead of content
      assert.ok(!res.error, 'listing must not fail when resolved paths are normalized');
      const names = (res as any[]).map((i) => i.name).sort();
      assert.deepStrictEqual(names, ['a.txt', 'b.js', 'c.dat'], 'all files must be listed');
      assert.strictEqual(
          (res as any[]).filter((i) => i.error !== undefined).length, 0,
          'no item must carry an error',
      );
    });
  });

  it('should pass resolved paths through untouched when normalizePath is false (win32)', async function() {
    await asWin32(async () => {
      const res:any = await rra.list(root, { normalizePath: false });
      // Without normalization the backslash-resolved path is fed to readdir()
      // as-is, which cannot be resolved on this POSIX host: the failure must
      // surface as a controlled IError, never as a thrown exception
      assert.ok(res.error, 'unnormalized backslash path must surface a controlled error');
      assert.strictEqual(res.error.code, 'ENOENT', 'unexpected error code: ' + res.error.code);
    });
  });

  it('should restore the real platform after the fake one was used', async function() {
    assert.strictEqual(process.platform, originalPlatform, 'platform must be restored');
  });
});
