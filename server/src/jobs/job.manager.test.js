'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

// Use a fixed test dir name so the jest.mock factory can reference it as a string literal.
// This avoids the jest hoisting restriction on out-of-scope variables.
const TEST_DIR = path.join(os.tmpdir(), 'vpos-jest-jobmanager');
const TEST_JOBS_DIR = path.join(TEST_DIR, 'jobs');

// Must mock config BEFORE requiring job.manager.
// jest.mock factories are hoisted, so we use __filename-stable string paths.
jest.mock('../config', () => {
  const path2 = require('path');
  const os2 = require('os');
  const root = path2.join(os2.tmpdir(), 'vpos-jest-jobmanager');
  return {
    storage: {
      root,
      jobs: path2.join(root, 'jobs'),
      cache: { assets: '', tts: '' },
      exports: '',
    },
    logging: { level: 'error' },
  };
});

// Mock pino to avoid transport issues in test environment
jest.mock('../lib/logger', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  child: jest.fn(() => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() })),
}));

beforeAll(() => {
  fs.mkdirSync(TEST_JOBS_DIR, { recursive: true });
});

afterAll(() => {
  fs.rmSync(TEST_DIR, { recursive: true, force: true });
});

const jobManager = require('./job.manager');

describe('jobManager.createJob', () => {
  test('creates a job with CREATED status', () => {
    const job = jobManager.createJob('Test script content');
    expect(job.status).toBe('CREATED');
    expect(job.id).toBeTruthy();
    expect(job.script).toBe('Test script content');
    expect(job.scenes).toEqual([]);
    expect(job.error).toBeNull();
  });

  test('persists the job to disk', () => {
    const job = jobManager.createJob('Persistence test');
    const retrieved = jobManager.getJob(job.id);
    expect(retrieved.id).toBe(job.id);
    expect(retrieved.script).toBe('Persistence test');
  });

  test('creates asset and audio subdirectories', () => {
    const job = jobManager.createJob('Directory test');
    const base = path.join(TEST_JOBS_DIR, job.id);
    expect(fs.existsSync(path.join(base, 'assets'))).toBe(true);
    expect(fs.existsSync(path.join(base, 'audio'))).toBe(true);
  });
});

describe('jobManager.getJob', () => {
  test('throws NotFoundError for unknown job ID', () => {
    expect(() => jobManager.getJob('nonexistent-id-xyz')).toThrow('Job not found');
  });
});

describe('jobManager.transitionJob', () => {
  test('transitions through the happy path states', () => {
    const job = jobManager.createJob('Transition test');
    const id = job.id;

    jobManager.transitionJob(id, 'PARSING');
    expect(jobManager.getJob(id).status).toBe('PARSING');

    jobManager.transitionJob(id, 'GENERATING_VOICE');
    expect(jobManager.getJob(id).status).toBe('GENERATING_VOICE');

    jobManager.transitionJob(id, 'FETCHING_ASSETS');
    expect(jobManager.getJob(id).status).toBe('FETCHING_ASSETS');

    jobManager.transitionJob(id, 'RENDERING');
    expect(jobManager.getJob(id).status).toBe('RENDERING');

    jobManager.transitionJob(id, 'COMPLETE');
    expect(jobManager.getJob(id).status).toBe('COMPLETE');
  });

  test('rejects an invalid state transition', () => {
    const job = jobManager.createJob('Invalid transition test');
    expect(() => jobManager.transitionJob(job.id, 'RENDERING')).toThrow(
      'Invalid state transition'
    );
  });

  test('rejects any transition from a terminal state', () => {
    const job = jobManager.createJob('Terminal state test');
    jobManager.transitionJob(job.id, 'PARSING');
    jobManager.transitionJob(job.id, 'GENERATING_VOICE');
    jobManager.transitionJob(job.id, 'FETCHING_ASSETS');
    jobManager.transitionJob(job.id, 'RENDERING');
    jobManager.transitionJob(job.id, 'COMPLETE');

    expect(() => jobManager.transitionJob(job.id, 'PARSING')).toThrow(
      'Invalid state transition'
    );
  });

  test('merges additional updates into the job', () => {
    const job = jobManager.createJob('Update merge test');
    const updated = jobManager.transitionJob(job.id, 'PARSING', {
      scenes: [{ index: 0, text: 'scene one' }],
    });
    expect(updated.scenes).toHaveLength(1);
    expect(jobManager.getJob(job.id).scenes).toHaveLength(1);
  });
});

describe('jobManager.failJob', () => {
  test('sets status to FAILED with error details', () => {
    const job = jobManager.createJob('Fail test');
    jobManager.transitionJob(job.id, 'PARSING');

    const err = new Error('Parse failed badly');
    err.code = 'PARSE_ERROR';

    const failed = jobManager.failJob(job.id, err);
    expect(failed.status).toBe('FAILED');
    expect(failed.error.code).toBe('PARSE_ERROR');
    expect(failed.error.message).toBe('Parse failed badly');
  });

  test('ignores failJob call on an already-terminal job', () => {
    const job = jobManager.createJob('Double fail test');
    jobManager.transitionJob(job.id, 'PARSING');
    jobManager.failJob(job.id, new Error('first failure'));

    const result = jobManager.failJob(job.id, new Error('second failure'));
    expect(result.error.message).toBe('first failure');
  });
});

describe('jobManager.updateProgress', () => {
  test('updates progress without changing state', () => {
    const job = jobManager.createJob('Progress test');
    jobManager.transitionJob(job.id, 'PARSING');

    jobManager.updateProgress(job.id, {
      stage: 'parsing',
      percent: 50,
      message: 'Halfway through parsing',
    });

    const updated = jobManager.getJob(job.id);
    expect(updated.status).toBe('PARSING');
    expect(updated.progress.percent).toBe(50);
    expect(updated.progress.message).toBe('Halfway through parsing');
  });
});


describe('jobManager.extractAssetAttribution (Task 8.2 - Legal Compliance)', () => {
  test('extracts attribution from Wikimedia entity-sourced images', () => {
    const scenes = [
      {
        index: 0,
        text: "Lionel Messi scored in Barcelona.",
        assets: [
          {
            type: "image",
            provider: "wikimedia",
            providerId: "Messi_2015.jpg",
            url: "https://upload.wikimedia.org/...",
            localPath: "/jobs/abc/assets/scene_0_0.jpg",
            entitySource: true,
            entityName: "Lionel Messi",
            entityType: "person",
            author: "José María Córdoba",
            licenseType: "CC BY-SA 3.0",
            sourceUrl: "https://commons.wikimedia.org/wiki/File:Messi_2015.jpg",
            attribution: "José María Córdoba / Wikimedia Commons (CC BY-SA 3.0)",
          }
        ]
      }
    ];
    
    const attributions = jobManager.extractAssetAttribution(scenes);
    
    expect(attributions).toHaveLength(1);
    expect(attributions[0]).toEqual({
      sceneIndex: 0,
      assetProvider: "wikimedia",
      entityName: "Lionel Messi",
      entityType: "person",
      author: "José María Córdoba",
      licenseType: "CC BY-SA 3.0",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Messi_2015.jpg",
      attributionText: "José María Córdoba / Wikimedia Commons (CC BY-SA 3.0)",
    });
  });
  
  test('skips stock provider assets (non-entity sources)', () => {
    // Stock provider assets should NOT be included in attribution
    const scenes = [
      {
        index: 0,
        text: "A generic scene.",
        assets: [
          {
            type: "image",
            provider: "pexels",
            providerId: "12345",
            url: "https://pexels.com/...",
            localPath: "/jobs/abc/assets/scene_0_0.jpg",
            // No entitySource flag - this is a stock image
          }
        ]
      }
    ];
    
    const attributions = jobManager.extractAssetAttribution(scenes);
    
    // Should be empty - stock providers not tracked for attribution
    expect(attributions).toHaveLength(0);
  });
  
  test('extracts attribution from multiple scenes', () => {
    // Multiple scenes with different entities
    const scenes = [
      {
        index: 0,
        text: "Camp Nou is located in Barcelona.",
        assets: [
          {
            type: "image",
            provider: "wikimedia",
            providerId: "Camp_Nou.jpg",
            entitySource: true,
            entityName: "Camp Nou",
            entityType: "place",
            author: "Bernard Gagnon",
            licenseType: "CC BY-SA 3.0",
            sourceUrl: "https://commons.wikimedia.org/wiki/File:Camp_Nou.jpg",
            attribution: "Bernard Gagnon / Wikimedia Commons (CC BY-SA 3.0)",
          }
        ]
      },
      {
        index: 1,
        text: "The Statue of Liberty in New York.",
        assets: [
          {
            type: "image",
            provider: "wikimedia",
            providerId: "Statue_of_Liberty.jpg",
            entitySource: true,
            entityName: "Statue of Liberty",
            entityType: "place",
            author: "Carol M. Highsmith",
            licenseType: "Public Domain",
            sourceUrl: "https://commons.wikimedia.org/wiki/File:Statue_of_Liberty.jpg",
            attribution: "Carol M. Highsmith / Wikimedia Commons (Public Domain)",
          }
        ]
      }
    ];
    
    const attributions = jobManager.extractAssetAttribution(scenes);
    
    expect(attributions).toHaveLength(2);
    expect(attributions[0].entityName).toBe("Camp Nou");
    expect(attributions[1].entityName).toBe("Statue of Liberty");
  });
  
  test('handles scenes without assets gracefully', () => {
    // Scene with no assets should be skipped gracefully
    const scenes = [
      {
        index: 0,
        text: "A scene with no assets.",
        // No assets property
      }
    ];
    
    const attributions = jobManager.extractAssetAttribution(scenes);
    
    expect(attributions).toHaveLength(0);
  });
  
  test('preserves all attribution fields for legal compliance (REQ-7.1, REQ-7.2)', () => {
    // Verify all required fields are present
    const scenes = [
      {
        index: 0,
        text: "An entity scene.",
        assets: [
          {
            type: "image",
            provider: "wikimedia",
            providerId: "Test.jpg",
            entitySource: true,
            entityName: "Test Entity",
            entityType: "event",
            author: "Test Author",
            licenseType: "CC BY 4.0",
            sourceUrl: "https://commons.wikimedia.org/wiki/File:Test.jpg",
            attribution: "Test Author / Wikimedia Commons (CC BY 4.0)",
          }
        ]
      }
    ];
    
    const attributions = jobManager.extractAssetAttribution(scenes);
    const attr = attributions[0];
    
    // Requirement 7.1: Include author, license type
    expect(attr).toHaveProperty("author");
    expect(attr).toHaveProperty("licenseType");
    
    // Requirement 7.2: Include source URL
    expect(attr).toHaveProperty("sourceUrl");
    expect(attr.sourceUrl).toContain("commons.wikimedia.org");
    
    // Requirement 7.3, 7.4: Include formatted attribution text
    expect(attr).toHaveProperty("attributionText");
    expect(attr.attributionText).toMatch(/^.+\s\/\s.+\(.+\)$/);
  });
  
});
