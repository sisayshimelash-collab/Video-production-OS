/**
 * Simple debug script to test entity detection with Messi biography script
 */
require('dotenv').config();

// Map the environment variable correctly
if (process.env.VPOS_GEMINI_API_KEY && !process.env.GEMINI_API_KEY) {
  process.env.GEMINI_API_KEY = process.env.VPOS_GEMINI_API_KEY;
}

const entityDetector = require('./src/services/entity/entity-detector.service');

// Create a simple logger
const log = {
  info: (meta, msg) => console.log(`[INFO] ${msg}`, meta),
  debug: (meta, msg) => console.log(`[DEBUG] ${msg}`, meta),
  warn: (meta, msg) => console.log(`[WARN] ${msg}`, meta),
  error: (meta, msg) => console.log(`[ERROR] ${msg}`, meta),
};

// Test scenes from a Messi biography script
const testScenes = [
  {
    text: "Lionel Messi was born on June 24, 1987, in Rosario, Argentina. His father, Jorge Horacio Messi, worked at a steel factory.",
  },
  {
    text: "At age 13, Messi moved to Barcelona with his family to join FC Barcelona's youth academy. He developed under the mentorship of coach Frank Rijkaard.",
  },
  {
    text: "Under Pep Guardiola's leadership, Barcelona became one of the most dominant teams in Europe. In 2009, they won the treble - La Liga, Copa del Rey, and the UEFA Champions League.",
  },
  {
    text: "In 2022, Argentina won the FIFA World Cup in Qatar with Messi lifting the trophy at age 35. He was named FIFA Best Player of the Year.",
  },
];

const fullScript = `
This is a documentary about Lionel Andres Messi, one of the greatest footballers of all time. 
Born in Rosario, Argentina, Messi's early career was shaped by his family's move to Barcelona.
At FC Barcelona, under coaches like Frank Rijkaard and Pep Guardiola, Messi achieved remarkable success.
His journey through different clubs including PSG and Inter Miami has made him a global icon.
`;

async function test() {
  console.log("=".repeat(80));
  console.log("Testing Entity Detection for Messi Biography Script");
  console.log("=".repeat(80));

  try {
    console.log(`\n📝 Testing ${testScenes.length} scenes for entity detection...\n`);

    const result = await entityDetector.batchDetectEntities(
      testScenes,
      fullScript,
      log
    );

    console.log("\n" + "=".repeat(80));
    console.log("ENTITY DETECTION RESULTS:");
    console.log("=".repeat(80));

    result.forEach((scene, idx) => {
      const entities = scene.entityDetection?.entities || [];
      console.log(`\nScene ${idx + 1}:`);
      console.log(`Text: "${scene.text.substring(0, 80)}..."`);
      console.log(`Entities detected: ${entities.length}`);

      if (entities.length > 0) {
        entities.forEach((entity) => {
          console.log(
            `  ✓ ${entity.name} (${entity.type}, confidence: ${(entity.confidence * 100).toFixed(0)}%)`
          );
        });
      } else {
        console.log(`  (No entities detected)`);
      }
    });

    const totalEntities = result.reduce(
      (sum, scene) => sum + (scene.entityDetection?.entities?.length || 0),
      0
    );

    console.log("\n" + "=".repeat(80));
    console.log(`✓ SUCCESS: Total ${totalEntities} entities detected across ${result.length} scenes`);
    console.log("=".repeat(80));

    if (totalEntities === 0) {
      console.log("\n⚠️ WARNING: No entities detected! This is the bug we're fixing.");
      process.exit(1);
    } else {
      console.log("\n✅ Entity detection is working correctly!");
      process.exit(0);
    }
  } catch (err) {
    console.error("\n❌ Error during testing:");
    console.error(err);
    process.exit(1);
  }
}

test();
