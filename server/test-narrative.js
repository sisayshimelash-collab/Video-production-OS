#!/usr/bin/env node
/**
 * Quick test for Narrative Intelligence Layer
 */

const { analyzeNarrative } = require('./src/services/narrative/narrative.service');

const testScript = `Lionel Messi is widely considered one of the greatest footballers of all time.
Born in 1987 in Rosario, Argentina, he showed extraordinary talent from a young age.
At age 13, he moved to Barcelona to join their youth academy.
He made his first-team debut in 2004 and quickly became a star.
In 2012, Messi achieved the incredible feat of scoring 91 goals in a calendar year.
This broke the previous record of 85 goals set by Gerd Müller in 1972.
His performance that year was simply phenomenal.
He led Barcelona to numerous victories and titles.
In 2015, Barcelona won the treble under Luis Enrique.
Messi's partnership with Suárez and Neymar was devastating.
After leaving Barcelona in 2021, he joined Paris Saint-Germain.
In 2022, he finally won the World Cup with Argentina.
This completed his legacy as one of the sport's all-time greats.`;

const testScenes = testScript.split('\n').filter(Boolean).map((text, index) => ({
  index,
  text: text.trim()
}));

async function test() {
  console.log('🧪 Testing Narrative Intelligence Layer\n');
  console.log(`Script: ${testScenes.length} scenes\n`);
  
  try {
    const result = await analyzeNarrative(
      testScript,
      testScenes,
      '', // No API key for quick test
      { info: console.log, warn: console.warn }
    );
    
    console.log('\n✅ SUCCESS!\n');
    console.log('Themes:', result.themes);
    console.log('\nNarrative Phases:');
    result.structure.forEach(s => {
      console.log(`  Scene ${s.sceneIndex + 1}: ${s.narrativePhase} (position: ${s.narrativePosition.toFixed(2)})`);
    });
    
    console.log('\nEmotional Flow:');
    result.emotionalFlow.forEach(e => {
      const bar = '█'.repeat(Math.round(e.emotionalIntensity * 20));
      console.log(`  Scene ${e.sceneIndex + 1}: ${bar} (${e.emotionalIntensity.toFixed(2)})`);
    });
    
  } catch (err) {
    console.error('❌ FAILED:', err.message);
    process.exit(1);
  }
}

test();
