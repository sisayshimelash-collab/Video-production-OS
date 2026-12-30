'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const config = require('../../config');
const { runFFmpeg } = require('../video/ffmpeg.helper');

/**
 * Small cached JPEG preview of a scene's current visual (images and video frames).
 * Generated cards (primitives) have no file - the client draws those itself - so this returns null.
 * Files live in storage/jobs/{id}/thumbs and are keyed by the asset path + its mtime, so a swapped
 * visual automatically gets a fresh thumbnail.
 */

const THUMB_WIDTH = 480;

function sourceFile(scene) {
  const asset = Array.isArray(scene && scene.assets) ? scene.assets[0] : null;
  if (!asset || asset.type === 'primitive' || !asset.localPath) return null;
  try {
    const st = fs.statSync(asset.localPath);
    return st.size > 0 ? { file: asset.localPath, mtime: st.mtimeMs, isVideo: asset.type === 'video' } : null;
  } catch {
    return null;
  }
}

async function getSceneThumbnail(jobId, scene, log) {
  const src = sourceFile(scene);
  if (!src) return null;
  const dir = path.join(config.storage.jobs, jobId, 'thumbs');
  fs.mkdirSync(dir, { recursive: true });
  const key = crypto.createHash('sha1').update(`${src.file}:${src.mtime}`).digest('hex').slice(0, 12);
  const out = path.join(dir, `scene_${scene.index}_${key}.jpg`);
  if (fs.existsSync(out) && fs.statSync(out).size > 0) return out;

  const args = ['-y', ...(src.isVideo ? ['-ss', '0.5'] : []), '-i', src.file, '-frames:v', '1',
    '-vf', `scale=${THUMB_WIDTH}:-2`, '-q:v', '4', out];
  try {
    await runFFmpeg(args, log);
  } catch (err) {
    if (src.isVideo) {
      // very short clips: retry from the first frame
      await runFFmpeg(['-y', '-i', src.file, '-frames:v', '1', '-vf', `scale=${THUMB_WIDTH}:-2`, '-q:v', '4', out], log);
    } else {
      throw err;
    }
  }
  // drop stale thumbnails of this scene
  for (const f of fs.readdirSync(dir)) if (f.startsWith(`scene_${scene.index}_`) && f !== path.basename(out)) { try { fs.unlinkSync(path.join(dir, f)); } catch { /* ignore */ } }
  return fs.existsSync(out) ? out : null;
}

module.exports = { getSceneThumbnail, sourceFile };
