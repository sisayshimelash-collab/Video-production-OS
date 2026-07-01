'use strict';

/**
 * Unit tests for Wikimedia Provider - searchImagesByEntity
 * 
 * Tests the entity-based image search implementation for Task 5.2.
 * Focuses on:
 *   - Two-stage search strategy (contextual -> name-only fallback)
 *   - Quality filtering (>=1920x1080 resolution)
 *   - License filtering (Public Domain, CC0, CC-BY, CC-BY-SA only)
 *   - Proper error handling and AssetRef format
 */

const axios = require('axios');
const { searchImagesByEntity, isAcceptableLicense } = require('./wikimedia.provider');
const { AssetFetchError } = require('../../../lib/errors');

// Mock axios to avoid real API calls
jest.mock('axios');

describe('searchImagesByEntity', () => {
  let mockLog;

  beforeEach(() => {
    // Mock logger
    mockLog = {
      info: jest.fn(),
      debug: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };

    // Clear all mocks
    jest.clearAllMocks();
  });

  test('returns images when contextual search succeeds', async () => {
    const entity = {
      name: 'Lionel Messi',
      type: 'person',
    };
    const sceneContext = 'Lionel Messi scored a stunning goal in the stadium';

    // Mock search results
    axios.get
      .mockResolvedValueOnce({
        data: {
          query: {
            search: [
              { title: 'File:Lionel_Messi_Goal.jpg' },
              { title: 'File:Messi_Celebration.jpg' },
            ],
          },
        },
      })
      // Mock image info results
      .mockResolvedValueOnce({
        data: {
          query: {
            pages: {
              '123': {
                title: 'File:Lionel_Messi_Goal.jpg',
                imageinfo: [{
                  url: 'https://upload.wikimedia.org/messi_goal.jpg',
                  thumburl: 'https://upload.wikimedia.org/messi_goal_1920.jpg',
                  width: 3000,
                  height: 2000,
                  thumbwidth: 1920,
                  thumbheight: 1280,
                  mime: 'image/jpeg',
                  extmetadata: {
                    LicenseShortName: { value: 'CC BY-SA 3.0' },
                    Artist: { value: 'Test Photographer' },
                  },
                }],
              },
              '124': {
                title: 'File:Messi_Celebration.jpg',
                imageinfo: [{
                  url: 'https://upload.wikimedia.org/messi_celebration.jpg',
                  thumburl: 'https://upload.wikimedia.org/messi_celebration_1920.jpg',
                  width: 2500,
                  height: 1800,
                  thumbwidth: 1920,
                  thumbheight: 1382,
                  mime: 'image/jpeg',
                  extmetadata: {
                    LicenseShortName: { value: 'CC BY 4.0' },
                    Artist: { value: 'Another Photographer' },
                  },
                }],
              },
            },
          },
        },
      });

    const results = await searchImagesByEntity(entity, sceneContext, 2, mockLog);

    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({
      type: 'image',
      provider: 'wikimedia',
      entityName: 'Lionel Messi',
      entityType: 'person',
      width: 1920,
      height: 1280,
    });
    expect(results[0].url).toContain('messi_goal');
    expect(mockLog.info).toHaveBeenCalledWith(
      expect.objectContaining({ searchStrategy: 'contextual' }),
      'Entity image search completed'
    );
  });

  test('falls back to entity name search when contextual search returns no results', async () => {
    const entity = {
      name: 'Camp Nou',
      type: 'place',
    };
    const sceneContext = 'The historic Camp Nou stadium in Barcelona';

    axios.get
      // Mock first search (contextual) - no results
      .mockResolvedValueOnce({
        data: {
          query: {
            search: [],
          },
        },
      })
      // Mock second search (name-only) - has results
      .mockResolvedValueOnce({
        data: {
          query: {
            search: [
              { title: 'File:Camp_Nou_Aerial.jpg' },
            ],
          },
        },
      })
      // Mock image info
      .mockResolvedValueOnce({
        data: {
          query: {
            pages: {
              '200': {
                title: 'File:Camp_Nou_Aerial.jpg',
                imageinfo: [{
                  url: 'https://upload.wikimedia.org/camp_nou.jpg',
                  thumburl: 'https://upload.wikimedia.org/camp_nou_1920.jpg',
                  width: 4000,
                  height: 3000,
                  thumbwidth: 1920,
                  thumbheight: 1440,
                  mime: 'image/jpeg',
                  extmetadata: {
                    LicenseShortName: { value: 'Public domain' },
                    Artist: { value: 'Wikimedia Commons' },
                  },
                }],
              },
            },
          },
        },
      });

    const results = await searchImagesByEntity(entity, sceneContext, 1, mockLog);

    expect(results).toHaveLength(1);
    expect(results[0].entityName).toBe('Camp Nou');
    expect(mockLog.info).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'Camp Nou' }),
      'No results with context - retrying with entity name only'
    );
    expect(mockLog.info).toHaveBeenCalledWith(
      expect.objectContaining({ searchStrategy: 'name-only' }),
      'Entity image search completed'
    );
  });

  test('filters out images below 1920x1080 resolution', async () => {
    const entity = { name: 'Test Entity', type: 'person' };

    axios.get
      .mockResolvedValueOnce({
        data: {
          query: {
            search: [
              { title: 'File:LowRes.jpg' },
              { title: 'File:HighRes.jpg' },
            ],
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          query: {
            pages: {
              '1': {
                title: 'File:LowRes.jpg',
                imageinfo: [{
                  url: 'https://example.com/lowres.jpg',
                  width: 1280,
                  height: 720,
                  thumbwidth: 1280,
                  thumbheight: 720,
                  mime: 'image/jpeg',
                  extmetadata: {
                    LicenseShortName: { value: 'CC BY 3.0' },
                    Artist: { value: 'Test' },
                  },
                }],
              },
              '2': {
                title: 'File:HighRes.jpg',
                imageinfo: [{
                  url: 'https://example.com/highres.jpg',
                  thumburl: 'https://example.com/highres_1920.jpg',
                  width: 3000,
                  height: 2000,
                  thumbwidth: 1920,
                  thumbheight: 1280,
                  mime: 'image/jpeg',
                  extmetadata: {
                    LicenseShortName: { value: 'CC BY 3.0' },
                    Artist: { value: 'Test' },
                  },
                }],
              },
            },
          },
        },
      });

    const results = await searchImagesByEntity(entity, 'context', 10, mockLog);

    expect(results).toHaveLength(1);
    expect(results[0].width).toBe(1920);
    expect(results[0].height).toBe(1280);
    expect(mockLog.debug).toHaveBeenCalledWith(
      expect.objectContaining({ width: 1280, height: 720 }),
      'Image filtered out: below 1920x1080 resolution'
    );
  });

  test('filters out images with unacceptable licenses', async () => {
    const entity = { name: 'Test Entity', type: 'person' };

    axios.get
      .mockResolvedValueOnce({
        data: {
          query: {
            search: [
              { title: 'File:BadLicense.jpg' },
              { title: 'File:GoodLicense.jpg' },
            ],
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          query: {
            pages: {
              '1': {
                title: 'File:BadLicense.jpg',
                imageinfo: [{
                  url: 'https://example.com/bad.jpg',
                  width: 1920,
                  height: 1080,
                  thumbwidth: 1920,
                  thumbheight: 1080,
                  mime: 'image/jpeg',
                  extmetadata: {
                    LicenseShortName: { value: 'CC BY-NC 2.0' }, // NonCommercial - not acceptable
                    Artist: { value: 'Test' },
                  },
                }],
              },
              '2': {
                title: 'File:GoodLicense.jpg',
                imageinfo: [{
                  url: 'https://example.com/good.jpg',
                  width: 1920,
                  height: 1080,
                  thumbwidth: 1920,
                  thumbheight: 1080,
                  mime: 'image/jpeg',
                  extmetadata: {
                    LicenseShortName: { value: 'CC BY-SA 4.0' },
                    Artist: { value: 'Test' },
                  },
                }],
              },
            },
          },
        },
      });

    const results = await searchImagesByEntity(entity, 'context', 10, mockLog);

    expect(results).toHaveLength(1);
    expect(results[0].licenseType).toBe('CC BY-SA 4.0');
    expect(mockLog.debug).toHaveBeenCalledWith(
      expect.objectContaining({ license: 'CC BY-NC 2.0' }),
      'Image filtered out: unacceptable license'
    );
  });

  test('throws AssetFetchError when no results found at all', async () => {
    const entity = { name: 'Unknown Entity', type: 'person' };

    axios.get
      // Mock both searches returning no results
      .mockResolvedValueOnce({
        data: { query: { search: [] } },
      })
      .mockResolvedValueOnce({
        data: { query: { search: [] } },
      });

    await expect(
      searchImagesByEntity(entity, 'context', 1, mockLog)
    ).rejects.toThrow('no results for entity');
  });

  test('throws AssetFetchError when no images meet quality requirements', async () => {
    const entity = { name: 'Test Entity', type: 'person' };

    axios.get
      .mockResolvedValueOnce({
        data: {
          query: {
            search: [{ title: 'File:Test.jpg' }],
          },
        },
      })
      // Image passes MIN_WIDTH (1000) but fails our 1920x1080 threshold
      .mockResolvedValueOnce({
        data: {
          query: {
            pages: {
              '1': {
                title: 'File:Test.jpg',
                imageinfo: [{
                  url: 'https://example.com/test.jpg',
                  width: 1600,
                  height: 900,
                  thumbwidth: 1600,
                  thumbheight: 900,
                  mime: 'image/jpeg',
                  extmetadata: {
                    LicenseShortName: { value: 'CC BY 3.0' },
                    Artist: { value: 'Test' },
                  },
                }],
              },
            },
          },
        },
      });

    await expect(
      searchImagesByEntity(entity, 'context', 1, mockLog)
    ).rejects.toThrow('none met quality (1920x1080) and license requirements');
  });
});

describe('isAcceptableLicense', () => {
  test('accepts Public Domain', () => {
    expect(isAcceptableLicense('Public domain')).toBe(true);
    expect(isAcceptableLicense('PUBLIC DOMAIN')).toBe(true);
  });

  test('accepts CC0', () => {
    expect(isAcceptableLicense('CC0')).toBe(true);
    expect(isAcceptableLicense('cc0')).toBe(true);
  });

  test('accepts all CC-BY versions', () => {
    expect(isAcceptableLicense('CC-BY-3.0')).toBe(true);
    expect(isAcceptableLicense('CC-BY-4.0')).toBe(true);
    expect(isAcceptableLicense('CC BY 3.0')).toBe(true);
  });

  test('accepts all CC-BY-SA versions', () => {
    expect(isAcceptableLicense('CC-BY-SA-3.0')).toBe(true);
    expect(isAcceptableLicense('CC-BY-SA-4.0')).toBe(true);
    expect(isAcceptableLicense('CC BY-SA 2.0')).toBe(true);
  });

  test('rejects CC-BY-NC (NonCommercial)', () => {
    expect(isAcceptableLicense('CC-BY-NC-2.0')).toBe(false);
    expect(isAcceptableLicense('CC BY-NC 3.0')).toBe(false);
  });

  test('rejects CC-BY-ND (NoDerivatives)', () => {
    expect(isAcceptableLicense('CC-BY-ND-2.0')).toBe(false);
    expect(isAcceptableLicense('CC BY-ND 3.0')).toBe(false);
  });

  test('rejects null or undefined', () => {
    expect(isAcceptableLicense(null)).toBe(false);
    expect(isAcceptableLicense(undefined)).toBe(false);
  });

  test('rejects empty string', () => {
    expect(isAcceptableLicense('')).toBe(false);
  });

  test('rejects non-string values', () => {
    expect(isAcceptableLicense(123)).toBe(false);
    expect(isAcceptableLicense({})).toBe(false);
  });
});
