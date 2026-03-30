/**
 * Re-applies Gradle fixes to dependencies after npm install (Expo / RN 0.73).
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const patches = [
  [
    path.join(root, 'tools/native-patches/expo-sharing-android-build.gradle'),
    path.join(root, 'node_modules/expo-sharing/android/build.gradle'),
  ],
  [
    path.join(root, 'tools/native-patches/ml-kit-text-recognition-android-build.gradle'),
    path.join(root, 'node_modules/@react-native-ml-kit/text-recognition/android/build.gradle'),
  ],
];

for (const [from, to] of patches) {
  if (!fs.existsSync(from)) continue;
  if (!fs.existsSync(path.dirname(to))) continue;
  fs.copyFileSync(from, to);
  console.log('[apply-native-patches]', path.relative(root, to));
}
