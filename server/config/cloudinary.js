'use strict';
const { v2: cloudinary } = require('cloudinary');
const images = require('../lib/images');

let configured = null;

function configureCloudinary(cfg) {
  cloudinary.config({
    cloud_name: cfg.cloudName,
    api_key: cfg.apiKey,
    api_secret: cfg.apiSecret,
    secure: true,
  });
  images.setCloudName(cfg.cloudName);
  configured = cfg;
  return cloudinary;
}

function explainCloudinaryError(err) {
  const code = err?.error?.http_code || err?.http_code;
  const msg = err?.error?.message || err?.message || String(err);
  if (code === 401 || /api_key|api secret|signature/i.test(msg)) {
    return 'Cloudinary rejected the credentials. Check CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET (Cloudinary console → Settings → API Keys).';
  }
  if (/cloud_name|Invalid cloud/i.test(msg) || code === 404) {
    return 'Cloudinary could not find that cloud. Check CLOUDINARY_CLOUD_NAME.';
  }
  return 'Cloudinary request failed: ' + msg;
}

/** Calls Cloudinary's authenticated ping endpoint to prove the key/secret/cloud name work. */
async function verifyCloudinary() {
  if (!configured) throw new Error('Cloudinary is not configured');
  try {
    await cloudinary.api.ping();
  } catch (err) {
    const e = new Error(explainCloudinaryError(err));
    e.cause = err;
    throw e;
  }
}

/** Upload a Buffer (from an admin upload) to Cloudinary. */
function uploadBuffer(buffer, options) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({ resource_type: 'image', ...options }, (err, result) => {
      if (err) reject(new Error(explainCloudinaryError(err)));
      else resolve(result);
    });
    stream.end(buffer);
  });
}

function getFolder() {
  return configured ? configured.folder : 'yaanam-routes';
}

module.exports = { cloudinary, configureCloudinary, verifyCloudinary, uploadBuffer, explainCloudinaryError, getFolder };
