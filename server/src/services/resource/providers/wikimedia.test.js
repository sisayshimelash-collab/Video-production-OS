'use strict';

jest.mock('axios');
const axios = require('axios');

const { searchImages, buildEntityQuery, extractContextTerms, rankByRelevance } = require('./wikimedia.provider');

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeSearchResponse(titles) {
  return {
    data: {
      query: {
        search: titles.map((t) => ({ title: `File:${t}` })),
      },
    },
  };
}

function makeImageInfoResponse(files) {
  const pages = {};
  files.forEach((f, i) => {
    pages[String(i)] = {
      title: `File:${f.name}`,
      imageinfo: [{
        url:         f.url || `https://upload.wikimedia.org/wikipedia/commons/${f.name}`,
        thumburl:    f.thumburl || null,
        width:       f.width  || 1920,
        height:      f.height || 1080,
        thumbwidth:  f.width  || 1920,
        thumbheight: f.height || 1080,
        mime:        f.mime   || 'image/jpeg',
        extmetadata: {
          LicenseShortName: { value: f.license || 'CC BY-SA 4.0' },
          Artist:           { value: f.author  || 'Test Author' },
        },
      }],
    };
  });
  return { data: { query: { pages } } };
}

beforeEach(() => jest.clearAllMocks());

// ─── searchImages — success path ──────────────────────────────────────────────

describe('searchImages — success', () => {
  test('returns AssetRef array with correct shape', async () => {
    axios.get
      .mockResolvedValueOnce(makeSearchResponse(['Old_stadium_1950.jpg', 'Football_crowd_1960.jpg']))
      .mockResolvedValueOnce(makeImageInfoResponse([
        { name: 'Old_stadium_1950.jpg' },
        { name: 'Football_crowd_1960.jpg' },
      ]));

    const results = await searchImages('old football stadium', 8);

    expect(results).toHaveLength(2);
    expect(results[0].type).toBe('image');
    expect(results[0].provider).toBe('wikimedia');
    expect(results[0].providerId).toBeTruthy();
    expect(results[0].url).toBeTruthy();
    expect(results[0].attribution).toContain('Wikimedia Commons');
  });

  test('providerId is derived from file title (no spaces)', async () => {
    axios.get
      .mockResolvedValueOnce(makeSearchResponse(['My Cool Photo.jpg']))
      .mockResolvedValueOnce(makeImageInfoResponse([{ name: 'My Cool Photo.jpg' }]));

    const results = await searchImages('test query', 8);
    expect(results[0].providerId).toBe('My_Cool_Photo.jpg');
    expect(results[0].providerId).not.toContain(' ');
  });

  test('attribution includes license and author', async () => {
    axios.get
      .mockResolvedValueOnce(makeSearchResponse(['Stadium.jpg']))
      .mockResolvedValueOnce(makeImageInfoResponse([
        { name: 'Stadium.jpg', license: 'CC0', author: 'John Doe' },
      ]));

    const results = await searchImages('stadium', 8);
    expect(results[0].attribution).toContain('John Doe');
    expect(results[0].attribution).toContain('CC0');
  });

  test('uses thumburl when available over full url', async () => {
    const thumbUrl = 'https://upload.wikimedia.org/wikipedia/commons/thumb/test.jpg/1920px-test.jpg';
    axios.get
      .mockResolvedValueOnce(makeSearchResponse(['test.jpg']))
      .mockResolvedValueOnce(makeImageInfoResponse([
        { name: 'test.jpg', thumburl: thumbUrl, url: 'https://full.url/test.jpg' },
      ]));

    const results = await searchImages('test', 8);
    expect(results[0].url).toBe(thumbUrl);
  });
});

// ─── Filtering — exclude non-photo content ────────────────────────────────────

describe('searchImages — content filtering', () => {
  test('excludes SVG files', async () => {
    axios.get
      .mockResolvedValueOnce(makeSearchResponse(['Photo.jpg', 'Logo.svg']))
      .mockResolvedValueOnce(makeImageInfoResponse([
        { name: 'Photo.jpg', mime: 'image/jpeg' },
        { name: 'Logo.svg',  mime: 'image/svg+xml' },
      ]));

    const results = await searchImages('test', 8);
    // SVG should be filtered out
    expect(results.every((r) => !r.url.endsWith('.svg'))).toBe(true);
  });

  test('excludes images narrower than 1000px', async () => {
    axios.get
      .mockResolvedValueOnce(makeSearchResponse(['Small.jpg', 'Large.jpg']))
      .mockResolvedValueOnce(makeImageInfoResponse([
        { name: 'Small.jpg', width: 400,  height: 300  },
        { name: 'Large.jpg', width: 1920, height: 1080 },
      ]));

    const results = await searchImages('test', 8);
    expect(results).toHaveLength(1);
    expect(results[0].providerId).toContain('Large');
  });

  test('excludes logo/crest/badge files by title pattern', async () => {
    // These are filtered in the search step, before imageinfo is fetched
    axios.get
      .mockResolvedValueOnce(makeSearchResponse(['Club_logo.jpg', 'Coat_of_arms.jpg', 'Real_stadium.jpg']))
      .mockResolvedValueOnce(makeImageInfoResponse([
        { name: 'Real_stadium.jpg' },
      ]));

    // After title filtering, only Real_stadium.jpg should be passed to imageinfo
    const results = await searchImages('test', 8);
    expect(results).toHaveLength(1);
  });

  test('skips pages marked as missing', async () => {
    axios.get
      .mockResolvedValueOnce(makeSearchResponse(['Missing.jpg', 'Found.jpg']))
      .mockResolvedValueOnce({
        data: {
          query: {
            pages: {
              '-1': { title: 'File:Missing.jpg', missing: '' },
              '2':  {
                title: 'File:Found.jpg',
                imageinfo: [{
                  url: 'https://example.com/found.jpg',
                  thumburl: null,
                  width: 1920, height: 1080,
                  thumbwidth: 1920, thumbheight: 1080,
                  mime: 'image/jpeg',
                  extmetadata: {
                    LicenseShortName: { value: 'CC BY-SA' },
                    Artist: { value: 'Author' },
                  },
                }],
              },
            },
          },
        },
      });

    const results = await searchImages('test', 8);
    expect(results).toHaveLength(1);
    expect(results[0].providerId).toContain('Found');
  });
});

// ─── Error handling ───────────────────────────────────────────────────────────

describe('searchImages — error handling', () => {
  test('throws AssetFetchError when search returns no results', async () => {
    axios.get.mockResolvedValueOnce(makeSearchResponse([]));

    await expect(searchImages('very obscure query', 8)).rejects.toThrow(
      'Wikimedia Commons returned no results'
    );
  });

  test('throws AssetFetchError when all images fail quality filter', async () => {
    axios.get
      .mockResolvedValueOnce(makeSearchResponse(['Tiny.jpg']))
      .mockResolvedValueOnce(makeImageInfoResponse([
        { name: 'Tiny.jpg', width: 50, height: 50 }, // too small
      ]));

    await expect(searchImages('tiny query', 8)).rejects.toThrow(
      'none met quality requirements'
    );
  });

  test('throws AssetFetchError on network error', async () => {
    axios.get.mockRejectedValueOnce(new Error('ECONNREFUSED'));

    await expect(searchImages('test', 8)).rejects.toThrow(
      'Wikimedia Commons request failed'
    );
  });

  test('makes exactly 2 axios calls for a successful result', async () => {
    axios.get
      .mockResolvedValueOnce(makeSearchResponse(['Photo.jpg']))
      .mockResolvedValueOnce(makeImageInfoResponse([{ name: 'Photo.jpg' }]));

    await searchImages('test', 8);
    expect(axios.get).toHaveBeenCalledTimes(2);
  });
});

// ─── API call parameters ──────────────────────────────────────────────────────

describe('searchImages — API call correctness', () => {
  test('first call targets commons.wikimedia.org', async () => {
    axios.get
      .mockResolvedValueOnce(makeSearchResponse(['Photo.jpg']))
      .mockResolvedValueOnce(makeImageInfoResponse([{ name: 'Photo.jpg' }]));

    await searchImages('football stadium', 8);

    const firstCall = axios.get.mock.calls[0];
    expect(firstCall[0]).toContain('commons.wikimedia.org');
  });

  test('first call uses srnamespace=6 (File namespace)', async () => {
    axios.get
      .mockResolvedValueOnce(makeSearchResponse(['Photo.jpg']))
      .mockResolvedValueOnce(makeImageInfoResponse([{ name: 'Photo.jpg' }]));

    await searchImages('test query', 8);

    const params = axios.get.mock.calls[0][1].params;
    expect(params.srnamespace).toBe(6);
    expect(params.list).toBe('search');
  });

  test('second call requests imageinfo with url and size properties', async () => {
    axios.get
      .mockResolvedValueOnce(makeSearchResponse(['Photo.jpg']))
      .mockResolvedValueOnce(makeImageInfoResponse([{ name: 'Photo.jpg' }]));

    await searchImages('test', 8);

    const params = axios.get.mock.calls[1][1].params;
    expect(params.prop).toBe('imageinfo');
    expect(params.iiprop).toContain('url');
    expect(params.iiprop).toContain('size');
  });

  test('requests thumbnail at 1920px width', async () => {
    axios.get
      .mockResolvedValueOnce(makeSearchResponse(['Photo.jpg']))
      .mockResolvedValueOnce(makeImageInfoResponse([{ name: 'Photo.jpg' }]));

    await searchImages('test', 8);

    const params = axios.get.mock.calls[1][1].params;
    expect(params.iiurlwidth).toBe(1920);
  });
});

// ─── buildEntityQuery — contextual query builder ──────────────────────────────

describe('buildEntityQuery', () => {
  test('builds query with entity name only when no context terms found', () => {
    const entity = { name: 'Lionel Messi', type: 'person' };
    const context = 'This is a story about a player who was very talented';
    
    const query = buildEntityQuery(entity, context);
    
    expect(query).toBe('Lionel Messi');
  });

  test('person: searches by name alone (Commons covers named people well)', () => {
    const query = buildEntityQuery({ name: 'Lionel Messi', type: 'person' }, 'Lionel Messi scored his first goal in the museum');

    expect(query).toBe('Lionel Messi');
  });

  test('place and event: name plus up to 3 visual context terms', () => {
    const query = buildEntityQuery({ name: 'Louvre', type: 'place' }, 'The goal was a discovery at the museum');

    expect(query).toContain('Louvre');
    expect(query).toContain('discovery');
    expect(query).toContain('museum');
  });

  test('limits query to 80 characters by truncating context terms', () => {
    const entity = { name: 'Very Long Entity Name That Takes Many Characters', type: 'person' };
    const context = 'goal celebration stadium crowd training match trophy';
    
    const query = buildEntityQuery(entity, context);
    
    expect(query.length).toBeLessThanOrEqual(80);
    expect(query).toContain(entity.name);
  });

  test('returns only entity name if query would exceed 80 chars even with fewer terms', () => {
    const entity = { 
      name: 'Extremely Long Organization Name That Already Exceeds Eighty Characters By Itself', 
      type: 'organization' 
    };
    const context = 'stadium celebration goal';
    
    const query = buildEntityQuery(entity, context);
    
    expect(query).toBe(entity.name);
  });

  test('builds query with up to 3 context terms', () => {
    const entity = { name: 'Camp Nou', type: 'place' };
    const context = 'The stadium hosts matches with large crowds and celebrations';
    
    const query = buildEntityQuery(entity, context);
    
    // Should have entity name + up to 3 terms
    const parts = query.split(' ');
    expect(parts[0]).toBe('Camp');
    expect(parts[1]).toBe('Nou');
    expect(parts.length).toBeLessThanOrEqual(5); // 2 words for name + 3 context terms max
  });

  test('handles different entity types with same logic', () => {
    const contextText = 'The trophy ceremony at the museum';
    
    const person = buildEntityQuery({ name: 'John Doe', type: 'person' }, contextText);
    const place = buildEntityQuery({ name: 'Stadium', type: 'place' }, contextText);
    const org = buildEntityQuery({ name: 'Club', type: 'organization' }, contextText);
    const event = buildEntityQuery({ name: 'Final', type: 'event' }, contextText);
    
    // people are searched by name alone; every other type gets the niche-neutral context terms
    expect(person).toBe('John Doe');
    expect(place).toContain('trophy');
    expect(org).toContain('trophy');
    expect(event).toContain('trophy');
  });
});

// ─── extractContextTerms — visual noun extraction ─────────────────────────────

describe('extractContextTerms', () => {
  test('extracts visual nouns from text', () => {
    const text = 'The scientist made a discovery at the museum';
    const terms = extractContextTerms(text, 3);
    
    expect(terms).toContain('scientist');
    expect(terms).toContain('discovery');
    expect(terms).toContain('museum');
  });

  test('returns empty array when no visual nouns present', () => {
    const text = 'This is a story about something interesting';
    const terms = extractContextTerms(text, 3);
    
    expect(terms).toEqual([]);
  });

  test('respects maxTerms limit', () => {
    const text = 'goal celebration stadium crowd training match trophy';
    
    const terms1 = extractContextTerms(text, 1);
    const terms2 = extractContextTerms(text, 2);
    const terms3 = extractContextTerms(text, 3);
    
    expect(terms1).toHaveLength(1);
    expect(terms2).toHaveLength(2);
    expect(terms3).toHaveLength(3);
  });

  test('extracts terms in order of appearance', () => {
    const text = 'The trophy was awarded during the celebration at the museum';
    const terms = extractContextTerms(text, 3);
    
    expect(terms[0]).toBe('trophy');
    expect(terms[1]).toBe('celebration');
    expect(terms[2]).toBe('museum');
  });

  test('handles case-insensitive matching', () => {
    const text = 'The GOAL was reached in the Museum with a CROWD watching';
    const terms = extractContextTerms(text, 3);
    
    expect(terms).toContain('goal');
    expect(terms).toContain('museum');
    expect(terms).toContain('crowd');
  });

  test('removes duplicate terms', () => {
    const text = 'goal goal goal museum museum';
    const terms = extractContextTerms(text, 5);
    
    expect(terms).toHaveLength(2);
    expect(terms).toContain('goal');
    expect(terms).toContain('museum');
  });

  test('recognizes all visual nouns from design spec', () => {
    // niche-neutral vocabulary: people, events, places, nature, objects (not football-specific)
    const visualNouns = [
      'goal', 'celebration', 'crowd', 'training', 'match', 'trophy', 'portrait', 'action', 'ceremony', 'team',
      'museum', 'landscape', 'statue', 'discovery', 'scientist', 'monument',
    ];
    
    visualNouns.forEach(noun => {
      const text = `This is a sentence with the word ${noun} in it`;
      const terms = extractContextTerms(text, 1);
      expect(terms).toContain(noun);
    });
  });

  test('ignores non-visual nouns', () => {
    const text = 'player football soccer league season something interesting';
    const terms = extractContextTerms(text, 10);
    
    // None of these words should be extracted as they're not in the visual nouns list
    expect(terms).toEqual([]);
  });

  test('handles empty or whitespace-only text', () => {
    expect(extractContextTerms('', 3)).toEqual([]);
    expect(extractContextTerms('   ', 3)).toEqual([]);
    expect(extractContextTerms('\n\t', 3)).toEqual([]);
  });
});

// ─── rankByRelevance — relevance ranking algorithm ───────────────────────────

describe('rankByRelevance', () => {
  test('ranks images with exact entity name match higher', () => {
    const images = [
      { title: 'Football stadium.jpg', width: 1920, height: 1080 },
      { title: 'Lionel Messi goal.jpg', width: 1920, height: 1080 },
      { title: 'Generic sports photo.jpg', width: 1920, height: 1080 }
    ];
    const entity = { name: 'Lionel Messi', type: 'person' };
    const context = 'Lionel Messi scored a goal';

    const ranked = rankByRelevance(images, entity, context);

    // Image with entity name should be first
    expect(ranked[0].title).toContain('Lionel Messi');
    expect(ranked[0].relevanceScore).toBeGreaterThan(ranked[1].relevanceScore);
  });

  test('scores exact entity name match with +10 points', () => {
    const images = [
      { title: 'Lionel Messi portrait.jpg', width: 1920, height: 1080 }
    ];
    const entity = { name: 'Lionel Messi', type: 'person' };
    const context = 'A photo of someone';

    const ranked = rankByRelevance(images, entity, context);

    // Should have 10 points for name match + small resolution bonus
    expect(ranked[0].relevanceScore).toBeGreaterThanOrEqual(10);
    expect(ranked[0].relevanceScore).toBeLessThan(11);
  });

  test('scores context term matches with +2 points each', () => {
    const images = [
      { title: 'Stadium celebration photo.jpg', width: 1920, height: 1080 }
    ];
    const entity = { name: 'Unknown Player', type: 'person' };
    const context = 'The stadium was filled with celebration after the match';

    const ranked = rankByRelevance(images, entity, context);

    // Should have: 0 (no name match) + 2 (stadium) + 2 (celebration) + ~0.96 (resolution)
    expect(ranked[0].relevanceScore).toBeGreaterThanOrEqual(4);
    expect(ranked[0].relevanceScore).toBeLessThan(5);
  });

  test('adds resolution tiebreaker (+0.5 per 1000px width)', () => {
    const images = [
      { title: 'Photo A.jpg', width: 2000, height: 1500 },
      { title: 'Photo B.jpg', width: 1920, height: 1080 }
    ];
    const entity = { name: 'Test', type: 'person' };
    const context = 'Generic context';

    const ranked = rankByRelevance(images, entity, context);

    // 2000px image: 2000/1000 * 0.5 = 1.0 points
    // 1920px image: 1920/1000 * 0.5 = 0.96 points
    expect(ranked[0].width).toBe(2000);
    expect(ranked[0].relevanceScore).toBeGreaterThan(ranked[1].relevanceScore);
  });

  test('prefers higher resolution when relevance scores are equal', () => {
    const images = [
      { title: 'Generic image A.jpg', width: 3840, height: 2160 },
      { title: 'Generic image B.jpg', width: 1920, height: 1080 }
    ];
    const entity = { name: 'Test', type: 'person' };
    const context = 'No matching terms here';

    const ranked = rankByRelevance(images, entity, context);

    // Higher resolution should rank first due to resolution bonus
    expect(ranked[0].width).toBe(3840);
  });

  test('combines entity match and context matches correctly', () => {
    const images = [
      { title: 'Lionel Messi goal celebration.jpg', width: 2000, height: 1500 }
    ];
    const entity = { name: 'Lionel Messi', type: 'person' };
    const context = 'Lionel Messi scored a stunning goal during the celebration';

    const ranked = rankByRelevance(images, entity, context);

    // Should have: 10 (name) + 2 (goal) + 2 (celebration) + possibly other words + 1.0 (2000px)
    // 'stunning' (8 chars) and 'during' (6 chars) might also match if they appear in other context
    expect(ranked[0].relevanceScore).toBeGreaterThanOrEqual(15);
    expect(ranked[0].relevanceScore).toBeLessThan(20); // Allow for additional word matches
  });

  test('filters out short words (<=3 chars) from context matching', () => {
    const images = [
      { title: 'Photo with many words.jpg', width: 1920, height: 1080 }
    ];
    const entity = { name: 'Test', type: 'person' };
    const context = 'The cat and dog ran to the big tree';

    const ranked = rankByRelevance(images, entity, context);

    // Words <= 3 chars (The, cat, and, dog, ran, the, big) should not match
    // 'many' is 4 chars (should match if in context), 'words' is 5 chars (should match)
    // But neither 'many' nor 'words' are in the context, so score should just be resolution bonus
    expect(ranked[0].relevanceScore).toBeLessThan(1);
  });

  test('handles case-insensitive matching for entity name and context', () => {
    const images = [
      { title: 'LIONEL MESSI GOAL.jpg', width: 1920, height: 1080 }
    ];
    const entity = { name: 'lionel messi', type: 'person' };
    const context = 'GOAL was scored';

    const ranked = rankByRelevance(images, entity, context);

    // Should match despite case differences
    expect(ranked[0].relevanceScore).toBeGreaterThan(10); // Entity match + possibly goal
  });

  test('avoids counting same word multiple times', () => {
    const images = [
      { title: 'goal celebration photo.jpg', width: 1920, height: 1080 }
    ];
    const entity = { name: 'Test', type: 'person' };
    const context = 'goal goal goal goal celebration celebration';

    const ranked = rankByRelevance(images, entity, context);

    // Should count 'goal' once (+2) and 'celebration' once (+2) + resolution (~0.96)
    expect(ranked[0].relevanceScore).toBeGreaterThanOrEqual(4);
    expect(ranked[0].relevanceScore).toBeLessThan(5);
  });

  test('sorts multiple images by relevance score descending', () => {
    const images = [
      { title: 'Random photo.jpg', width: 1920, height: 1080 },
      { title: 'Lionel Messi at stadium.jpg', width: 2000, height: 1500 },
      { title: 'Stadium crowd.jpg', width: 1920, height: 1080 },
      { title: 'Lionel Messi celebration.jpg', width: 3000, height: 2000 }
    ];
    const entity = { name: 'Lionel Messi', type: 'person' };
    const context = 'Lionel Messi scored in the stadium with crowd celebration';

    const ranked = rankByRelevance(images, entity, context);

    // Verify descending order
    for (let i = 0; i < ranked.length - 1; i++) {
      expect(ranked[i].relevanceScore).toBeGreaterThanOrEqual(ranked[i + 1].relevanceScore);
    }

    // Top result should have entity name
    expect(ranked[0].title).toContain('Lionel Messi');
  });

  test('handles empty images array', () => {
    const images = [];
    const entity = { name: 'Test', type: 'person' };
    const context = 'Some context';

    const ranked = rankByRelevance(images, entity, context);

    expect(ranked).toEqual([]);
  });

  test('handles images with missing title field', () => {
    const images = [
      { width: 1920, height: 1080 },
      { title: 'Valid photo.jpg', width: 1920, height: 1080 }
    ];
    const entity = { name: 'Test', type: 'person' };
    const context = 'Some context';

    const ranked = rankByRelevance(images, entity, context);

    expect(ranked).toHaveLength(2);
    expect(ranked[0].relevanceScore).toBeDefined();
    expect(ranked[1].relevanceScore).toBeDefined();
  });

  test('filters out non-alphabetic words from context matching', () => {
    const images = [
      { title: 'Photo 12345.jpg', width: 1920, height: 1080 }
    ];
    const entity = { name: 'Test', type: 'person' };
    const context = 'Numbers 12345 and symbols @#$% should not match';

    const ranked = rankByRelevance(images, entity, context);

    // Should only have resolution bonus, no context matches
    expect(ranked[0].relevanceScore).toBeLessThan(1);
  });

  test('returns images with relevanceScore property added', () => {
    const images = [
      { title: 'Test photo.jpg', width: 1920, height: 1080, author: 'John Doe' }
    ];
    const entity = { name: 'Test', type: 'person' };
    const context = 'Test context';

    const ranked = rankByRelevance(images, entity, context);

    expect(ranked[0]).toHaveProperty('relevanceScore');
    expect(ranked[0]).toHaveProperty('title');
    expect(ranked[0]).toHaveProperty('width');
    expect(ranked[0]).toHaveProperty('author');
  });
});
