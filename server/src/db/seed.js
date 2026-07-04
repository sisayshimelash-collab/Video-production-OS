"use strict";

require('dotenv').config();
const { pool, testConnection } = require('./connection');

// Initial niche data with prompts and voice configurations
const INITIAL_NICHES = [
  {
    name: 'Sleep Stories',
    description: 'Calm, reflective, nature-focused visuals for sleep and relaxation content',
    icon: '🌙',
    voiceProvider: 'fish-audio',
    voiceName: null,
    voiceReferenceId: '3cd5d89dd17a4709903c79ee8f6334ec', // FISH_VOICE_NIGHTMARE (calm, soothing)
    prompt: `You are generating stock visual search keywords for a slow, reflective, sleep-friendly narration channel.

The narration is abstract and emotional — it will rarely contain concrete objects, people, or places.

Do NOT attempt to extract literal nouns from the sentence. Instead, assign each scene a mood from this list based on its emotional tone:

**Mood Categories:**
- Peace / Hope: sunrise, calm lake, soft morning light, open field
- Reflection / Acceptance: rain on window, empty road, quiet forest path, still water
- Melancholy: fog, bare trees, dim window light, empty chair by window

For every scene, output 2-3 search keywords built ONLY from this visual vocabulary, matched to the scene's mood.

**Strict Rules:**
- NEVER search for people, faces, or human subjects
- NEVER search for text, quotes, or abstract concepts as keywords
- NEVER use urban, office, or technology imagery
- Every keyword phrase must be a physical, filmable natural scene
- Prioritize slow, static-feeling scenes over action or movement
- If unsure of mood, default to Reflection

Output only the search keyword phrase per scene, nothing else.`,
    notes: 'Initial sleep channel prompt - nature focused, no people'
  },
  {
    name: 'Sports Highlights',
    description: 'Action-packed, energetic, competitive sports visuals',
    icon: '⚽',
    voiceProvider: 'fish-audio',
    voiceName: null,
    voiceReferenceId: 'a71d8b7cfd8c488a8353473e012cf40d', // FISH_VOICE_EXPLAINER (energetic)
    prompt: `You are generating stock visual search keywords for a high-energy sports highlight channel.

Focus on ACTION, ENERGY, and COMPETITION.

**Visual Priorities:**
1. Athletes in action (running, jumping, competing, training)
2. Sports equipment and facilities (stadium, field, gym, arena)
3. Victory moments (celebration, podium, trophy)
4. Training intensity (determination, sweat, focus)
5. Team dynamics (collaboration, strategy, unity)

**Keyword Formula:**
- Use 3-5 words: "athlete sprinting track competition"
- Include movement: "soccer player scoring goal celebration"
- Show intensity: "basketball dunk slow motion"
- Gender-specific when script indicates: "male athlete training", "female runner"

**Strict Rules:**
- ALWAYS include sport-specific action
- Use "athlete", "player", "competitor" with activity
- For statistics scenes: show the sport action, NOT charts
- Match gender to script pronouns
- Prefer VIDEO over photos (high energy needs motion)

Output format: searchKeywords as specific, action-focused phrases.`,
    notes: 'Sports highlight reel prompt - action and energy focused'
  },
  {
    name: 'Tech Explainers',
    description: 'Clean, modern, innovation-focused technology visuals',
    icon: '💻',
    voiceProvider: 'edge-tts',
    voiceName: 'en-US-AndrewNeural', // Clear, professional male voice
    voiceReferenceId: null,
    prompt: `You are generating stock visual search keywords for a modern tech explainer channel.

Focus on INNOVATION, CLARITY, and FUTURISTIC AESTHETICS.

**Visual Priorities:**
1. Modern workspaces (clean desk, monitors, minimal design)
2. Technology devices (laptops, phones, screens, circuits)
3. Innovation processes (prototyping, coding, designing)
4. Abstract tech (data visualization, network graphics, digital interfaces)
5. People with tech (developer coding, designer working, engineer testing)

**Keyword Formula:**
- Use 3-4 words: "software developer coding screen"
- Include tech elements: "modern office workspace laptop"
- Show innovation: "engineer examining circuit board"
- Keep it clean: "minimalist tech workspace design"

**Strict Rules:**
- Avoid outdated technology (no old CRT monitors, floppy disks)
- Use "modern", "digital", "clean" aesthetic
- For abstract concepts: use workspace or device visuals
- Gender-neutral unless script specifies
- Prefer bright, well-lit scenes

Output format: searchKeywords as modern, tech-focused phrases.`,
    notes: 'Tech channel prompt - modern and clean aesthetic'
  },
  {
    name: 'History Documentaries',
    description: 'Archival, vintage, educational historical content',
    icon: '📜',
    voiceProvider: 'edge-tts',
    voiceName: 'en-GB-RyanNeural', // British narrator voice
    voiceReferenceId: null,
    prompt: `You are generating stock visual search keywords for a history documentary channel.

Focus on AUTHENTICITY, PERIOD ACCURACY, and EDUCATIONAL VALUE.

**Visual Priorities:**
1. Historical photographs (vintage photos, archival images, period portraits)
2. Historical settings (castles, battlefields, ancient buildings, monuments)
3. Period artifacts (documents, tools, weapons, clothing)
4. Historical reenactments (period-accurate scenes)
5. Maps and timelines (geographical context, historical progression)

**Keyword Formula:**
- Use time period: "1920s historical photograph"
- Include context: "world war 2 archival footage"
- Show setting: "medieval castle stone fortress"
- Be specific: "victorian era portrait photograph"

**Visual Primitive Selection:**
- Use "image_pan" for pre-1990 historical content (Ken Burns effect)
- Use "stock" for modern historical sites or reenactments
- styleProfile: ALWAYS use "vintage_grain" for historical content

**Strict Rules:**
- AVOID person names (use "historical figure portrait" not "Napoleon Bonaparte")
- AVOID specific event names (use "historical battle scene" not "Battle of Waterloo")
- Use "vintage photograph", "archival", "historical" prefixes
- Match time period to narration
- Prefer sepia, black-and-white, or aged aesthetics

Output format: searchKeywords with historical context and period markers.`,
    notes: 'History channel prompt - archival and period-accurate'
  },
  {
    name: 'Business & Entrepreneurship',
    description: 'Professional, entrepreneurial, office-focused content',
    icon: '💼',
    voiceProvider: 'fish-audio',
    voiceName: null,
    voiceReferenceId: '5ff8e1e9dca74af9979d00e126b52cbe', // FISH_VOICE_ENGAGING_NARRATOR
    prompt: `You are generating stock visual search keywords for a business and entrepreneurship channel.

Focus on PROFESSIONALISM, AMBITION, and WORKPLACE DYNAMICS.

**Visual Priorities:**
1. Entrepreneurs at work (startup office, co-working space, home office)
2. Business meetings (collaboration, presentation, discussion)
3. Success moments (handshake, celebration, achievement)
4. Challenges (stress, determination, problem-solving)
5. Growth indicators (charts, graphs, upward trends)

**Keyword Formula:**
- Use 3-4 words: "entrepreneur working laptop office"
- Show activity: "business meeting presentation team"
- Include emotion: "determined businessman working late"
- Context matters: "startup office workspace modern"

**Strict Rules:**
- Match gender to script (male entrepreneur, female CEO, businesswoman)
- For statistics: show PEOPLE working, not just charts
- Prefer modern, professional settings
- Show diversity when script is gender-neutral
- Balance success and struggle visuals

Output format: searchKeywords focused on professional, entrepreneurial scenes.`,
    notes: 'Business channel prompt - professional and aspirational'
  }
];

async function seedDatabase() {
  console.log('🌱 Seeding database with initial niches...\n');

  try {
    // Test connection
    await testConnection();
    console.log('');

    // Check if data already exists
    const [existingNiches] = await pool.query('SELECT COUNT(*) as count FROM niches');
    if (existingNiches[0].count > 0) {
      console.log('⚠️  Database already contains niches. Skipping seed.');
      console.log('   Run with --force to reseed.\n');
      process.exit(0);
    }

    // Insert niches and prompts
    for (const niche of INITIAL_NICHES) {
      console.log(`📝 Creating niche: ${niche.icon} ${niche.name}`);
      
      // Insert niche with voice configuration
      const [nicheResult] = await pool.query(
        'INSERT INTO niches (name, description, icon, voice_provider, voice_name, voice_reference_id) VALUES (?, ?, ?, ?, ?, ?)',
        [niche.name, niche.description, niche.icon, niche.voiceProvider, niche.voiceName, niche.voiceReferenceId]
      );
      
      const nicheId = nicheResult.insertId;
      
      // Insert initial prompt
      await pool.query(
        'INSERT INTO niche_prompts (niche_id, version, prompt_text, is_active, notes) VALUES (?, ?, ?, ?, ?)',
        [nicheId, 'v1.0', niche.prompt, true, niche.notes]
      );
      
      console.log(`   ✅ Created with prompt v1.0\n`);
    }

    console.log('🎉 Database seeded successfully!\n');
    console.log('Created niches:');
    INITIAL_NICHES.forEach(n => console.log(`  ${n.icon} ${n.name}`));
    console.log('');
    
    process.exit(0);
  } catch (error) {
    console.error('❌ Seed failed:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

// Run seed
seedDatabase();
