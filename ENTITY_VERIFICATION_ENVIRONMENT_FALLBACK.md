# Specific Entity Verification & Environmental Fallback - COMPLETE ✅

## 🎯 **Critical Issue Identified**

**Video:** Anglerfish documentary  
**Problem:** System substituted **wrong species** when anglerfish assets were unavailable

**What Happened:**
- Script entirely about: **"anglerfish"** (deep-sea fish with bioluminescent lure)
- Stock databases lacked: anglerfish-specific footage  
- System substituted: **jellyfish**, **lionfish**, **sardines** ❌
- Result: Viewers see obviously WRONG animals throughout the video

**Why This is Critical:**
- Showing wrong species is **worse than showing abstract environments**
- Jellyfish, lionfish, and sardines are **visibly different** from anglerfish
- Breaks documentary credibility and viewer trust
- Generic "fish" was better than specific wrong species

---

## ✅ **Solution: RULE 11 - Entity Verification & Environmental Fallback**

### **Two-Tier Safety System:**

**Tier 1: Strict Entity Lock**
- Detect when script is about a SPECIFIC BIOLOGICAL ENTITY
- Flag core subject (e.g., "anglerfish", "axolotl", "coelacanth")
- PRIMARY keywords must use the specific entity name
- FORBID substituting other distinct species

**Tier 2: Environmental Fallback**
- If specific entity unavailable in stock databases
- Switch to ENVIRONMENT/ATMOSPHERE keywords
- Show habitat, not substitute species
- Better to show "deep ocean abyss" than "jellyfish"

---

## 🔍 **How It Works**

### **Step 1: Core Subject Entity Detection**

**AI analyzes full script to detect:**
1. Is there a specific biological/technical entity as main subject?
2. Is it mentioned 3+ times? (core subject threshold)
3. Is it highly specific (not generic like "fish" or "building")?

**Biological Entities:**
- Specific species: "anglerfish", "mantis shrimp", "axolotl", "narwhal"
- Rare organisms: "blobfish", "mimic octopus", "glass frog", "coelacanth"
- Extinct creatures: "dodo", "mammoth", "saber-tooth tiger"

**Technical Entities:**
- Specific machines: "SR-71 Blackbird", "Saturn V rocket"
- Specific buildings: "Burj Khalifa", "Colosseum"
- Specific inventions: "telegraph machine", "cotton gin"

**Detection Criteria:**
- 3+ mentions of entity name = core subject
- Highly specific (not "fish", but "anglerfish")
- Result: Flag as `strictEntityLock: true`

---

### **Step 2: Generate Environment-Based Fallback Keywords**

**For PRIMARY searchKeywords:**
```
Use the specific entity name
→ "anglerfish deep sea bioluminescent lure"
```

**For FALLBACK searchKeywordsFallback:**
```
Use environment/atmosphere (NOT other species!)
→ "deep ocean abyss darkness bioluminescence"
❌ NOT: "jellyfish glowing"
❌ NOT: "lionfish underwater"
❌ NOT: "fish deep sea"
```

**New JSON Fields Added:**
- `strictEntityLock`: true/false
- `coreEntity`: "anglerfish" (or null)
- `environmentFallback`: "deep ocean abyss darkness"

---

## 📊 **Before vs After Comparison**

### **Anglerfish Video - Scene 1**

**Scene Text:** "The anglerfish lurks in the darkest depths"

**Before (Wrong Species Substitution):**
```
PRIMARY: "anglerfish deep sea"
FALLBACK: "deep sea fish glowing" 
→ Stock lacking "anglerfish" → tries fallback
→ "deep sea fish" returns: lionfish, jellyfish, sardines
→ Result: WRONG SPECIES shown ❌
```

**After (Environmental Fallback):**
```
PRIMARY: "anglerfish deep sea bioluminescent lure"
FALLBACK: "deep ocean abyss darkness mysterious"
→ Stock lacking "anglerfish" → tries fallback
→ "deep ocean abyss darkness" returns: abstract deep-sea environments
→ Result: Mysterious ocean depths (thematically correct) ✅
```

---

### **Anglerfish Video - Scene 3**

**Scene Text:** "Its glowing lure attracts unsuspecting prey"

**Before (Wrong Species):**
```
PRIMARY: "anglerfish glowing lure"
FALLBACK: "glowing fish underwater"
→ Returns: bioluminescent jellyfish ❌
→ Result: Jellyfish shown (completely different organism)
```

**After (Environmental):**
```
PRIMARY: "anglerfish glowing lure deep ocean"
FALLBACK: "bioluminescence ocean darkness underwater light"
→ Returns: bioluminescent underwater scenes, dark ocean with light
→ Result: Abstract glow in darkness (correct atmosphere) ✅
```

---

## 🌊 **Environment-Based Fallback Categories**

### **Deep Sea Creatures** (anglerfish, coelacanth, giant squid)

**Environment Keywords:**
- "deep ocean abyss darkness"
- "ocean trench black water"
- "underwater depths mysterious"

**Atmospheric Keywords:**
- "mysterious marine depths"
- "underwater darkness bioluminescence"
- "deep sea pressure darkness"

**Abstract Keywords:**
- "deep sea silhouette mysterious"
- "ocean abyss shadows"
- "underwater void darkness"

---

### **Rare Amphibians** (axolotl, glass frog, fire salamander)

**Environment Keywords:**
- "freshwater aquatic habitat plants"
- "tropical pond ecosystem"
- "clear water vegetation"

**Atmospheric Keywords:**
- "aquatic plants underwater"
- "freshwater habitat closeup"
- "tropical pond life"

**Abstract Keywords:**
- "aquatic amphibian habitat"
- "freshwater ecosystem macro"
- "pond life vegetation detail"

---

### **Rare Marine Life** (mantis shrimp, mimic octopus, leafy sea dragon)

**Environment Keywords:**
- "coral reef ecosystem colorful"
- "tropical ocean reef vibrant"
- "marine habitat biodiversity"

**Atmospheric Keywords:**
- "underwater coral habitat"
- "reef ecosystem diversity"
- "tropical marine life"

**Abstract Keywords:**
- "coral reef life macro"
- "ocean reef biodiversity"
- "marine ecosystem detail"

---

### **Extinct/Ancient Creatures** (dodo, mammoth, saber-tooth tiger)

**Environment Keywords:**
- "prehistoric landscape ancient"
- "ice age tundra wilderness"
- "ancient world environment"

**Atmospheric Keywords:**
- "prehistoric era atmosphere"
- "ancient wilderness historical"
- "extinction historical illustration"

**Abstract Keywords:**
- "prehistoric animal habitat"
- "ancient creature environment"
- "historical extinction memorial"

---

### **Specific Aircraft/Vehicles** (SR-71 Blackbird, Concorde)

**Environment Keywords:**
- "aviation history museum display"
- "aircraft hangar vintage"
- "aerospace engineering facility"

**Atmospheric Keywords:**
- "aviation golden age nostalgic"
- "flight history documentary"
- "aerospace engineering historic"

**Abstract Keywords:**
- "aviation milestone photograph"
- "flight history archival"
- "aerospace achievement memorial"

---

## ✅ **Mandatory Rules Implemented**

1. **If entity mentioned 3+ times** → Flag as `strictEntityLock: true`
2. **PRIMARY keywords use entity name** → "anglerfish deep sea"
3. **FALLBACK keywords use environment** → "deep ocean abyss darkness"
4. **NEVER substitute other species** → NO "jellyfish" for "anglerfish"
5. **Better abstract than wrong** → "ocean darkness" > "lionfish"

---

## 🎯 **Quality Check Updated**

Added 9th checkpoint:
```
9. ✓ If about a specific rare entity, do fallback keywords use ENVIRONMENT 
     (not other species)? ("deep ocean abyss" not "jellyfish")
```

---

## 📝 **Examples Added to Prompt**

**RULE 11 EXAMPLE: Anglerfish Video**

Scene 1:
- PRIMARY: "anglerfish deep sea bioluminescent lure"
- FALLBACK: "deep ocean abyss darkness mysterious"
- strictEntityLock: true
- coreEntity: "anglerfish"

Scene 3:
- PRIMARY: "anglerfish glowing lure deep ocean"
- FALLBACK: "bioluminescence ocean darkness underwater light"
- ❌ WRONG: "jellyfish glowing"
- ❌ WRONG: "lionfish underwater"

**Why This Matters:**
- Shows: "deep ocean abyss" ✅ (thematically correct)
- NOT: "jellyfish" ❌ (wrong species)
- NOT: "lionfish" ❌ (wrong species)

---

## 🎬 **Expected Results**

### **For Anglerfish Video:**

**When anglerfish assets available:**
- Shows actual anglerfish footage ✅
- Uses PRIMARY keywords successfully

**When anglerfish assets unavailable:**
- Shows deep ocean environments ✅
- Shows bioluminescence in darkness ✅
- Shows mysterious marine depths ✅
- **NEVER shows:** jellyfish, lionfish, sardines, or other wrong species ❌

### **For Axolotl Video:**

**When axolotl assets available:**
- Shows actual axolotl footage ✅

**When axolotl assets unavailable:**
- Shows freshwater aquatic habitats ✅
- Shows underwater plants and vegetation ✅
- **NEVER shows:** other salamanders, newts, or wrong amphibians ❌

### **For Coelacanth Video:**

**When coelacanth assets available:**
- Shows actual coelacanth footage ✅

**When coelacanth assets unavailable:**
- Shows ancient ocean environments ✅
- Shows mysterious deep-sea silhouettes ✅
- **NEVER shows:** other "prehistoric fish" or wrong species ❌

---

## 🛡️ **Semantic Integrity Protection**

**Priority Hierarchy:**

1. **BEST:** Show the specific entity ("anglerfish")
2. **GOOD:** Show the environment/atmosphere ("deep ocean abyss")
3. **ACCEPTABLE:** Show abstract representation ("underwater darkness")
4. **NEVER:** Show a different recognizable species ("jellyfish", "lionfish")

**Why This Matters:**
- Wrong species = **credibility loss**
- Viewers immediately notice species mismatches
- Abstract environments maintain documentary feel
- Environmental shots are thematically accurate

---

## 📁 **Files Modified**

- `server/src/services/parser/gemini.service.js`
  - Added RULE 11: Specific Entity Verification & Environmental Fallback (200+ lines)
  - Core subject detection algorithm
  - Environment-based fallback categories (5 categories)
  - Mandatory rules for entity locking
  - New JSON fields: strictEntityLock, coreEntity, environmentFallback
  - Updated quality check (9th checkpoint)
  - Added anglerfish video example

---

## 🚀 **Status**

✅ **COMPLETE** - All syntax verified, no diagnostics errors

The system now:
- Detects specific biological/technical entities (3+ mentions)
- Locks PRIMARY keywords to entity name
- Generates ENVIRONMENTAL fallback keywords
- FORBIDS wrong species substitution
- Maintains semantic integrity and documentary credibility

**Your rare species videos will now show correct species OR thematic environments! 🎉**

---

## 🎓 **Usage Guidelines**

**For Video Creators:**

When creating scripts about rare/specific entities:
- Mention entity name clearly and frequently (3+ times)
- System will detect and apply entity lock automatically
- If entity unavailable, you'll see thematic environments (better than wrong species)

**For System Operators:**

Monitor logs for:
- `strictEntityLock: true` indicators
- `coreEntity: "entityName"` flags
- Fallback keyword usage patterns
- Asset availability for rare species

**Future Improvements:**
- Build custom asset library for rare species
- Partner with specialized wildlife stock providers
- Add illustration/animation fallbacks for extinct species
- Implement entity-specific visual styles
