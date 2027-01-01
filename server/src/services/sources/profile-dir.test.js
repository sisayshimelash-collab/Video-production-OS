'use strict';

const { profileParentDir } = require('./source-recorder');

const MB = 1024 * 1024;
const withFree = (mb) => ({ platform: 'linux', dir: '/mem', access: () => {}, statfs: () => ({ bavail: mb, bsize: MB }) });

it('keeps Chrome\'s profile in memory when there is room', () => {
  expect(profileParentDir(withFree(4096))).toBe('/mem');
});

it('uses the normal temp folder when memory is small, missing, not writable, or not Linux', () => {
  expect(profileParentDir(withFree(64))).toBeUndefined();
  expect(profileParentDir({ ...withFree(4096), statfs: () => { throw new Error('ENOENT'); } })).toBeUndefined();
  expect(profileParentDir({ ...withFree(4096), access: () => { throw new Error('EACCES'); } })).toBeUndefined();
  expect(profileParentDir({ ...withFree(4096), platform: 'win32' })).toBeUndefined();
});
