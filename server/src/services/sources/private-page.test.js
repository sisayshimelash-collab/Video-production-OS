'use strict';

const { newPrivatePage } = require('./private-page');

const fakeBrowser = () => {
  const context = { newPage: jest.fn(async () => ({})) };
  return { context, newPage: jest.fn(), createBrowserContext: jest.fn(async () => context) };
};

it('opens every page in one private context per browser, never in the on-disk profile', async () => {
  const a = fakeBrowser(); const b = fakeBrowser();
  await Promise.all([newPrivatePage(a), newPrivatePage(a)]);
  await newPrivatePage(b);
  expect(a.createBrowserContext).toHaveBeenCalledTimes(1);
  expect(a.context.newPage).toHaveBeenCalledTimes(2);
  expect(b.createBrowserContext).toHaveBeenCalledTimes(1);
  expect(a.newPage).not.toHaveBeenCalled();
});

it('tries again after the context could not be created', async () => {
  const a = fakeBrowser();
  a.createBrowserContext.mockRejectedValueOnce(new Error('busy'));
  await expect(newPrivatePage(a)).rejects.toThrow('busy');
  await expect(newPrivatePage(a)).resolves.toBeDefined();
});
