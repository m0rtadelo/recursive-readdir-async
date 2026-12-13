/**
 * @packageDocumentation
 * project: recursive-readdir-async
 * @author: m0rtadelo (ricard.figuls)
 * @license MIT
 * 2018
 */

/**
 * A fs.Stats object provides information about a file.
 * @external fs.Stats
 * @see https://nodejs.org/api/fs.html#fs_classfs_stats
 */

/** Options/Settings available for this module */
export interface IOptions {
   /** The list will return an array of items. The tree will return the items structured like the file system.
    *  Default: LIST */
  mode?: number,
  /** If true, files and folders of folders and subfolders will be listed. If false, only the files and folders
   *  of the select directory will be listed. Default: true */
  recursive?: boolean,
  /** If true a stats object (with file information) will be added to every item. If false this info is not added.
   *  Default: false. */
  stats?: boolean,
  /** If true and mode is LIST, the list will be returned with files only. If true and mode is TREE, the directory
   *  structures without files will be deleted. If false, all empty and non empty directories will be listed.
   *  Default: true */
  ignoreFolders?: boolean,
  /** If true, lowercase extensions will be added to every item in the extension object property
   *  (file.TXT => info.extension = ".txt"). Default: false */
  extensions?: boolean,
  /** If true, folder depth information will be added to every item starting with 0 (initial path), and will be
   *  incremented by 1 in every subfolder. Default: false */
  deep?: boolean,
  /** Computes the canonical pathname by resolving ., .. and symbolic links. Default: true */
  realPath?: boolean,
  /** Normalizes windows style paths by replacing double backslahes with single forward
   *  slahes (unix style). Default: true */
  normalizePath?: boolean,
  /** Positive filter the items: only items which DO (partially or completely) match one of the
   *  strings in the include array will be returned. Default: [] */
  include?: string[],
  /** Negative filter the items: only items which DO NOT (partially or completely) match any of the
   *  strings in the exclude array will be returned. Default: [] */
  exclude?: string[],
  /** Adds the content of the file into the item (base64 format). Default: false */
  readContent?: boolean,
  /** Sets the encoding format to use in the readFile FS native node function (ascii, base64, binary, hex,
   *  ucs2/ucs-2/utf16le/utf-16le, utf8/utf-8, latin1). Default: 'base64' */
  encoding?: BufferEncoding,
}

/** Definition for the common dto object that contains information of the files and folders */
export interface IBase {
  /** The filename of the file */
  name: string,
  /** The filename of the file (buffer version) */
  nameb: Buffer,
  /** The title of the file (no extension) */
  title: string,
  /** The path of the file */
  path: string,
  /** The path of the file (buffer version) */
  pathb: Buffer,
  /** The fullname of the file (path & name & extension) */
  fullname: string,
  /** The fullname of the file (path & name & extension buffer version) */
  fullnameb: Buffer,
  /**  The extension of the file with dot in lowercase */
  extension?: string,
  /** The depth of current content */
  deep?: number,
  /** True for directory, false for files */
  isDirectory?: boolean,
  /** If something goes wrong the error comes here */
  error?: IError|any,
  /** Custom key to add custom properties */
  custom?: any,
}

/** Definition for the main Error object that contains information of the current exception */
export interface IError {
  /** The raw error returned by service */
  error: any,
  /** Path where the error raises exception */
  path: string,
  [index:number]: any,
}

/** Definition for the Item object that contains information of files used in this module */
export interface IFile extends IBase {
  /** The content of the file in a base64 string by default */
  data?: string,
  /** The stats (information) of the file */
  stats?: _fs.Stats,
}

/** Definition for the Item object that contains information of folders used by this module */
export interface IFolder extends IBase {
  /** The content of the Folder (if any) */
  content?:(IFile|IFolder)[]|IError,
}

/**
 * Progress/extension callback invoked for each item after its information is collected.
 * `index` is the 1-based count of items processed so far in the traversal (strictly
 * monotonic); `total` is the number of items discovered so far (monotonic; equals the
 * final item count once the traversal completes — the total cannot be known upfront
 * in a lazy recursive walk).
 * Return `true` to remove the item from the resulting list.
 */
export type ProgressCallback = (item: IFile|IFolder, index: number, total: number) => boolean|void;

/**
 * Per-traversal state, threaded through the recursion instead of module-level
 * globals so concurrent list() calls with different options cannot race:
 * - processed/discovered: progress counters for the callback (refs #39)
 * - sep: path separator used to join child paths (refs #42, replaces the
 *   former module-level `pathSimbol` global)
 * @private
 */
interface ITraversalState {
  processed: number;
  discovered: number;
  sep: string;
}

/** @readonly constant for mode LIST to be used in Options */
export const LIST = 1;

/** @readonly constant for mode TREE to be used in Options */
export const TREE = 2;

/**
 * native FS module
 * @see https://nodejs.org/api/fs.html#fs_file_system
 * @external
 */
import * as _fs from 'fs';
/** native node fs object */
export const FS = _fs;

/**
 * native PATH module
 * @external
 * @see https://nodejs.org/api/path.html#path_path
 */
import * as _path from 'path';
/** native node path object */
export const PATH = _path;

/**
 * Internal, non-enumerable key used to carry the `readdir` Dirent of each item
 * through the traversal, so `statDirItem` can skip the per-item `stat()`
 * syscall when the entry type is already known (refs #57).
 * @private
 */
const DIRENT: unique symbol = Symbol('dirent');

/**
 * Returns a Promise with Stats info of the item (file/folder/...)
 * @param buffer the name of the object to get stats from
 * @returns {Promise<fs.Stats>} stat object information
 * @async
 */
export async function stat(buffer:Buffer): Promise<_fs.Stats> {
  return new Promise(function(resolve, reject) {
    FS.stat(buffer, function(err: any, stats: _fs.Stats) {
      if (err) {
        reject(err);
      } else {
        resolve(stats);
      }
    });
  });
}

/**
 * Returns a Promise with content (data) of the file
 * @param file the name of the file to read content from
 * @param encoding format for returned data (ascii, base64, binary, hex, ucs2/ucs-2/utf16le/utf-16le,
 *  utf8/utf-8, latin1). Default: base64
 * @returns {Promise<string>} data content string (base64 format by default)
 * @async
 */
export async function readFile(file: Buffer, encoding: BufferEncoding|undefined = 'base64'): Promise<string> {
  return new Promise(function(resolve, reject) {
    FS.readFile(file, { encoding }, function(err: any, data: string) {
      if (err) {
        reject(err);
      } else {
        resolve(data);
      }
    });
  });
}

/**
 * Returns if an item should be added based on include/exclude options.
 * @param path the item fullpath
 * @param settings the options configuration to use
 * @returns {boolean} if item must be added
 * @private
 */
function checkItem(path: string, settings: IOptions): boolean {
  if (settings.exclude) {
    for (const value of settings.exclude) {
      if (path.includes(value)) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Adds optional keys to item
 * @param obj the item object
 * @param file the filename
 * @param settings the options configuration to use
 * @param deep The deep level
 * @returns void
 * @private
 */
function addOptionalKeys(obj:IBase, file: string, settings: IOptions, deep: number) {
  if (settings.extensions) {
    obj.extension = (PATH.extname(file)).toLowerCase();
  }
  if (settings.deep) {
    obj.deep = deep;
  }
}

/**
 * Reads content and creates a valid IBase collection
 * @param rpath Path relative to
 * @param data Model
 * @param settings the options configuration to use
 * @param deep The deep level
 * @param sep Path separator used to join child paths
 * @param resolve Promise resolve
 * @param reject Promise reject
 * @returns void
 */
function read(rpath: string, data: any, settings: IOptions, deep: number, sep: string, resolve: any, reject: any) {
  // Reading with withFileTypes: each Dirent carries the entry type for free,
  // avoiding one stat() syscall per item later in the traversal (refs #57).
  // encoding 'buffer' keeps Dirent.name as a Buffer at runtime (same as the
  // old readdir(path, 'buffer') behavior, preserving nameb/fullnameb items);
  // the cast is needed because @types/node 16 has no overload for
  // withFileTypes + encoding:'buffer' (Dirent.name is typed as string).
  FS.readdir(rpath, { withFileTypes: true, encoding: 'buffer' } as any, function(error: any, entries: any[]) {
  // If error reject them
    if (error) {
      reject(error);
    } else {
      const removeExt = (file: string) => {
        const extSize = PATH.extname(file).length;
        return file.substring(0, file.length - (extSize > 0 ? extSize : 0));
      };
      // Iterate through elements (files and folders)
      for (const entry of entries) {
        const file: Buffer = entry.name;
        const path = rpath + (rpath.endsWith(sep) ? '' : sep);
        const obj:IBase = {
          name: file.toString(),
          nameb: file,
          title: removeExt(file.toString()),
          path: rpath,
          pathb: Buffer.from(rpath),
          fullname: path + file.toString(),
          fullnameb: Buffer.concat([Buffer.from(path), file]),
        };
        // Non-enumerable: invisible to JSON.stringify/deep-equal consumers
        Object.defineProperty(obj, DIRENT, { value: entry, enumerable: false, configurable: true });
        if (checkItem(obj.fullname, settings)) {
          addOptionalKeys(obj, file.toString(), settings, deep);
          data.push(obj);
        }
      }

      // Finish, returning content
      resolve(data);
    }
  });
}

/**
 * Returns a Promise with an objects info array
 * @param path the item fullpath to be searched for
 * @param settings the options configuration to use
 * @param deep folder depth value
 * @param state per-traversal state: progress counters and path separator (refs #39, #42)
 * @param knownReal already-resolved real path of `path`, when available (refs #57)
 * @returns {Promise<IBase[]>} the file object info
 * @private
 */
async function myReaddir(
    path: string, settings: IOptions, deep: number, state: ITraversalState, knownReal?: string,
): Promise<IBase[]> {
  const data:IBase[] = [];
  return new Promise(function(resolve, reject) {
    try {
      const startRead = (rpath: string) => {
        // Reading contents of path
        read(rpath, data, settings, deep, state.sep, resolve, reject);
      };
      if (settings.realPath === false) {
        // The resolved path is never used in this mode: skip the realpath()
        // syscall entirely (refs #57).
        startRead(path);
      } else if (knownReal !== undefined) {
        // Already resolved upstream (root seeding / cycle detection): reuse
        // it instead of resolving the very same path again (refs #57).
        startRead(settings.normalizePath && process.platform === 'win32' ? normalizePath(knownReal) : knownReal);
      } else {
        // Asynchronously computes the canonical pathname by resolving ., .. and symbolic links.
        FS.realpath(path, function(err: any, rpath: string) {
          if (err) {
            rpath = path;
          } else if (settings.normalizePath && process.platform === 'win32') {
            // On Windows backslashes are always path separators (never filename
            // characters), so normalizing a resolved path is always safe.
            // On POSIX, backslashes inside resolved paths are legitimate
            // filename characters and must be preserved (refs #41); user
            // input is normalized once, upfront, in list().
            rpath = normalizePath(rpath);
          }
          startRead(rpath);
        });
      }
    } catch (err) {
      // If error reject them
      reject(err);
    }
  });
}

/**
 * Normalizes windows style paths by replacing backslashes with forward slashes (unix style).
 * Only safe for user-provided input or Windows-resolved paths: on POSIX a backslash
 * is a valid filename character, so paths discovered during traversal must never be
 * normalized there (refs #41).
 * @param path windows/unix path
 * @return {string} normalized path (unix style)
 * @private
 */
function normalizePath(path: string): string {
  return path.toString().replace(/\\/g, '/');
}

/**
     * Search if the fullname exist in the include array
     * @param fullname - The fullname of the item to search for
     * @param settings the options to be used
     * @returns true if exists
     */
function exists(fullname: string, settings: IOptions): boolean {
  if (settings.include) {
    for (const value of settings.include) {
      if (fullname.includes(value)) {
        return true;
      }
    }
  }
  return false;
}

/**
   * Removes paths that not match the include array
   * @param settings the options to be used
   * @param content items list
   * @returns void
   */
function onlyInclude(settings: IOptions, content: (IFile|IFolder)[]) {
  if (settings.include && settings.include.length > 0) {
    for (let i = content.length - 1; i > -1; i--) {
      const item = content[i];

      if (settings.mode === TREE && item.isDirectory && (item as IFolder).content) continue;

      if (!exists(item.fullname, settings)) {
        content.splice(i, 1);
      }
    }
  }
}

/**
 * Returns an array of items in path
 * @param path path
 * @param settings the options to be used
 * @param progress callback progress
 * @param deep deep index information
 * @param visited set of already-visited real paths (cycle detection, refs #37)
 * @param state per-traversal state: progress counters and path separator (refs #39, #42)
 * @param knownReal already-resolved real path of `path`, when available (refs #57)
 * @returns {object[]} array with file information
 * @private
 */
async function listDir(
    path: string, settings: IOptions, progress: ProgressCallback|undefined, deep: number,
    visited: Set<string>, state: ITraversalState, knownReal?: string,
): Promise<(IFile|IFolder)[]|IError> {
  let content: (IFile|IFolder)[];
  try {
    content = await myReaddir(path, settings, deep, state, knownReal);
  } catch (err) {
    return { 'error': err, 'path': path };
  }
  state.discovered += content.length;

  if (settings.stats || settings.recursive || !settings.ignoreFolders ||
    settings.readContent || settings.mode === TREE) {
    content = await statDir(content, settings, progress, deep, visited, state);
  }

  onlyInclude(settings, content);

  return content;
}

/**
 * Maximum number of sibling entries processed concurrently within a single
 * directory (refs #57). Nested descents reuse the same bound per level, so
 * the total in-flight work stays bounded by SIBLING_CONCURRENCY * depth.
 * @private
 */
const SIBLING_CONCURRENCY = 16;

/**
 * Returns an object with all items with selected options
 * @param collection items list
 * @param settings the options to use
 * @param progress callback progress
 * @param deep folder depth
 * @param visited set of already-visited real paths (cycle detection, refs #37)
 * @param state per-traversal state: progress counters and path separator (refs #39, #42)
 * @returns {object[]} array with file information
 * @private
 */
async function statDir(
    collection:(IFile|IFolder)[], settings: IOptions, progress: ProgressCallback|undefined, deep: number,
    visited: Set<string>, state: ITraversalState,
): Promise<(IFile|IFolder)[]> {
  const n = collection.length;
  if (n === 0) {
    return collection;
  }
  // Bounded-concurrency processing of sibling entries (refs #57): every index
  // is fully processed (type resolution + optional recursive descent) by
  // exactly one worker of a small pool. Results are assembled afterwards to
  // preserve the exact order the old sequential loop produced: kept items in
  // directory order, followed by descendant blocks in reverse index order.
  const removed: boolean[] = new Array(n).fill(false);
  const blocks: ((IFile|IFolder)[]|undefined)[] = new Array(n);
  let cursor = 0;
  const processIndex = async (i: number): Promise<void> => {
    try {
      const item = collection[i];
      blocks[i] = await statDirItem(item, settings, progress, deep, visited, state);
      if (progress !== undefined) {
        // Meaningful, monotonic values for the whole traversal (refs #39).
        // Note: with concurrent processing the callback fires in completion
        // order rather than directory order; index/total remain monotonic.
        state.processed += 1;
        if (progress(item, state.processed, state.discovered) === true) {
          // Documented ProgressCallback semantics: returning true removes
          // this item from the resulting list.
          removed[i] = true;
        }
      }
    } catch (err) {
      collection[i].error = err;
    }
  };
  const worker = async (): Promise<void> => {
    let i = cursor;
    cursor += 1;
    while (i < n) {
      await processIndex(i);
      i = cursor;
      cursor += 1;
    }
  };
  const pool: Promise<void>[] = [];
  const size = Math.min(SIBLING_CONCURRENCY, n);
  for (let w = 0; w < size; w++) {
    pool.push(worker());
  }
  await Promise.all(pool);

  // Assemble the result preserving the legacy ordering: kept top-level items
  // in directory order, then descendant blocks in reverse index order (the
  // order the old descending sequential loop appended them). A removed
  // folder's block is still appended: the legacy code spliced the folder
  // item after concatenating its children.
  const out:(IFile|IFolder)[] = [];
  for (let i = 0; i < n; i++) {
    const item = collection[i];
    if (removed[i]) {
      continue;
    }
    if (item.isDirectory && settings.ignoreFolders &&
      !((item as IFolder).content) && item.error === undefined) {
      continue;
    }
    out.push(item);
  }
  for (let i = n - 1; i >= 0; i--) {
    const block = blocks[i];
    if (block !== undefined) {
      // Plain loop instead of push(...block): blocks can be arbitrarily
      // large and the spread operator has an argument-count limit
      for (let k = 0; k < block.length; k++) {
        out.push(block[k]);
      }
    }
  }
  return out;
}

/**
 * Returns updated information of a single item: resolves its type, optional
 * content and (when recursive) its descendant block
 * @param item the item to process
 * @param settings the options configuration to use
 * @param progress callback progress (forwarded to nested traversals)
 * @param deep folder depth
 * @param visited set of already-visited real paths (cycle detection, refs #37)
 * @param state per-traversal state: progress counters and path separator (refs #39, #42)
 * @returns {object[]|undefined} the LIST-mode descendant block of a folder, undefined otherwise
 * @private
 */
async function statDirItem(
    item:(IFile|IFolder), settings: IOptions, progress: ProgressCallback|undefined, deep: number,
    visited: Set<string>, state: ITraversalState,
): Promise<(IFile|IFolder)[]|undefined> {
  // Regular files and real directories carry their type in the Dirent
  // returned by readdir: skip the per-item stat() syscall unless we need the
  // Stats object or the entry type is not definitive (symlinks, junctions,
  // sockets, ... must be resolved through stat to keep legacy behavior)
  // (refs #57).
  const entry = (item as any)[DIRENT] as _fs.Dirent|undefined;
  if (settings.stats || entry === undefined || (!entry.isFile() && !entry.isDirectory())) {
    const stats = await stat(item.fullnameb);
    item.isDirectory = stats.isDirectory();
    if (settings.stats) {
      (item as IFile).stats = stats;
    }
  } else {
    item.isDirectory = entry.isDirectory();
  }
  if (settings.readContent && !item.isDirectory) {
    (item as IFile).data = await readFile(item.fullnameb, settings.encoding);
  }
  if (item.isDirectory && settings.recursive) {
    const folder: IFolder = item;
    // Cycle detection: never descend into a directory whose real path has
    // already been visited (e.g. a symlink pointing to an ancestor). Without
    // this, symlink loops recurse forever until the stack/memory is exhausted.
    // The has/add pair runs without an await in between, so concurrent
    // workers cannot descend into the same target twice. The resolved path
    // is also reused as the descent base (knownReal) so the child myReaddir
    // does not resolve the same path twice (refs #57).
    let knownReal: string|undefined;
    if (visited !== undefined) {
      let real = folder.fullname;
      try {
        real = await FS.promises.realpath(folder.fullname);
      } catch (e) {
        // unresolvable path: keep fullname so we still attempt the descent
      }
      if (visited.has(real)) {
        return undefined;
      }
      visited.add(real);
      knownReal = real;
    }
    if (settings.mode === LIST) {
      const result: (IFile|IFolder)[]|IError = await listDir(
          folder.fullname, settings, progress, deep + 1, visited, state, knownReal,
      );
      if (Array.isArray(result)) {
        return result.length ? result : undefined;
      }
      // Surface the nested read error on the folder item itself instead of
      // swallowing it (statDir keeps items carrying an error, so the folder
      // stays in the list). Fixes #38.
      folder.error = result;
      return undefined;
    }
    const treeResult: (IFile|IFolder)[]|IError = await listDir(
        folder.fullname, settings, progress, deep + 1, visited, state, knownReal,
    );
    // Only real arrays are treated as folder content (an IError result is kept as-is)
    folder.content = Array.isArray(treeResult) ? (treeResult.length === 0 ? undefined : treeResult) : treeResult;
  }

  return undefined;
}

/**
 * Returns a javascript object with directory items information (non blocking async with Promises)
 * @param path the path to start reading contents
 * @param [options] options (mode, recursive, stats, ignoreFolders)
 * @param [progress] callback with item data and progress info for each item
 * @returns promise array with file/folder information
 * @async
 */
export async function list(
    path: string, options?: IOptions|ProgressCallback, progress?: ProgressCallback,
): Promise<(IFile|IFolder)[]|IError|any> {
  // options skipped?
  if (typeof options === 'function') {
    progress = options;
  }
  // Setting default settings
  const settings = {
    mode: (options as IOptions)?.mode || LIST,
    recursive: (options as IOptions)?.recursive === undefined ? true : (options as IOptions).recursive,
    stats: (options as IOptions)?.stats === undefined ? false : (options as IOptions).stats,
    ignoreFolders: (options as IOptions)?.ignoreFolders === undefined ? true : (options as IOptions).ignoreFolders,
    extensions: (options as IOptions)?.extensions === undefined ? false : (options as IOptions).extensions,
    deep: (options as IOptions)?.deep === undefined ? false : (options as IOptions).deep,
    realPath: (options as IOptions)?.realPath === undefined ? true : (options as IOptions).realPath,
    normalizePath: (options as IOptions)?.normalizePath === undefined ? true : (options as IOptions).normalizePath,
    include: (options as IOptions)?.include || [],
    exclude: (options as IOptions)?.exclude || [],
    readContent: (options as IOptions)?.readContent === undefined ? false : (options as IOptions).readContent,
    encoding: (options as IOptions)?.encoding || undefined,
  };
  // Per-traversal state (refs #39, #42): the separator used to join child
  // paths used to live in a module-level global (`pathSimbol`), which made
  // concurrent list() calls with different `normalizePath` options race.
  const state: ITraversalState = {
    processed: 0,
    discovered: 0,
    sep: settings.normalizePath === false ? PATH.sep : '/',
  };
  if (settings.normalizePath !== false) {
    // User-provided root: backslashes are treated as windows-style separators
    // on every platform (legacy behavior, see the normalizePath option docs).
    // Paths discovered during traversal are NOT normalized on POSIX, where
    // backslashes are valid filename characters (refs #41).
    path = path.toString().replace(/\\/g, '/');
  }

  // Reading contents
  // Seed the cycle-detection set with the root's real path so symlinks pointing
  // back to an ancestor are not followed (refs #37). The resolved path is also
  // reused as the descent base so the root is not resolved twice (refs #57).
  const visited = new Set<string>();
  let rootReal: string|undefined;
  try {
    rootReal = await FS.promises.realpath(path);
    visited.add(rootReal);
  } catch (e) {
    // unresolvable root: listDir will report the error as usual
  }
  return listDir(path, settings, progress, 0, visited, state, rootReal);
}
