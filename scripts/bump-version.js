#!/usr/bin/env node
/**
 * Version manager for android/version.properties (single source of truth),
 * kept in step with the iOS project.
 *
 *   node scripts/bump-version.js show          -> print current values
 *   node scripts/bump-version.js code          -> versionCode += 1
 *   node scripts/bump-version.js code 60        -> versionCode = 60
 *   node scripts/bump-version.js name 2.1.0     -> versionName = 2.1.0
 *   node scripts/bump-version.js sync          -> iOS takes Android's values
 *
 * versionCode MUST strictly increase on every Play Store upload (any track).
 * versionName is the human-facing string (bump on user-visible releases).
 *
 * Every write also sets the iOS app's MARKETING_VERSION and
 * CURRENT_PROJECT_VERSION to the same name and code. They were left at the
 * template's 1.0 once, and App.js's update check — which compares the running
 * version's major number with the backend's — then stopped every iOS build
 * at launch with "Major update available".
 */
'use strict';

const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'android', 'version.properties');
const IOS_PROJECT = path.join(
  __dirname,
  '..',
  'ios',
  'tourkokan.xcodeproj',
  'project.pbxproj',
);

function read() {
  const txt = fs.readFileSync(FILE, 'utf8');
  const code = /VERSION_CODE=(\d+)/.exec(txt);
  const name = /VERSION_NAME=(.+)/.exec(txt);
  return {
    code: code ? parseInt(code[1], 10) : 0,
    name: name ? name[1].trim() : '0.0.0',
  };
}

function write({ code, name }) {
  const out =
`# App version — single source of truth for Android builds.
# Managed via: npm run version:code  /  npm run version:name -- <x.y.z>
# versionCode MUST increase on EVERY Play Store upload (any track).
VERSION_CODE=${code}
VERSION_NAME=${name}
`;
  fs.writeFileSync(FILE, out);
  writeIos({ code, name });
}

/** The iOS app reports the same version and build number as Android. */
function writeIos({ code, name }) {
  if (!fs.existsSync(IOS_PROJECT)) {
    return;
  }
  const txt = fs.readFileSync(IOS_PROJECT, 'utf8');
  const out = txt
    .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${name};`)
    .replace(
      /CURRENT_PROJECT_VERSION = [^;]+;/g,
      `CURRENT_PROJECT_VERSION = ${code};`,
    );
  if (out !== txt) {
    fs.writeFileSync(IOS_PROJECT, out);
  }
}

const [, , cmd, arg] = process.argv;
const cur = read();

switch (cmd) {
  case 'code': {
    const next = arg ? parseInt(arg, 10) : cur.code + 1;
    if (Number.isNaN(next)) {
      console.error('versionCode must be an integer');
      process.exit(1);
    }
    write({ code: next, name: cur.name });
    console.log(`versionCode: ${cur.code} -> ${next}   (versionName ${cur.name})`);
    break;
  }
  case 'name': {
    if (!arg) {
      console.error('Usage: npm run version:name -- <x.y.z>');
      process.exit(1);
    }
    write({ code: cur.code, name: arg });
    console.log(`versionName: ${cur.name} -> ${arg}   (versionCode ${cur.code})`);
    break;
  }
  case 'sync':
    write(cur);
    console.log(`iOS set to ${cur.name} (${cur.code}), as Android`);
    break;
  case 'show':
  default:
    console.log(`versionCode=${cur.code}  versionName=${cur.name}`);
}
