import type { DevFile, DevLanguage, DevProject, DevTemplateKey, GameEntry, KeyMappingItem } from '../types/gamingDev';

export function detectDevLanguage(path: string): DevLanguage {
  const lower = path.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'js';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'ts';
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.java')) return 'java';
  if (lower.endsWith('.kt') || lower.endsWith('.kts')) return 'kotlin';
  if (lower.endsWith('.c') || lower.endsWith('.h')) return 'c';
  if (lower.endsWith('.cpp') || lower.endsWith('.hpp') || lower.endsWith('.cc')) return 'cpp';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.xml') || lower.endsWith('.svg')) return 'xml';
  if (lower.endsWith('.md')) return 'md';
  return 'txt';
}

export const DEFAULT_KEY_MAPPINGS: KeyMappingItem[] = [
  { id: 'km-up', action: 'Move Forward / Up', key: 'W', code: 'KeyW' },
  { id: 'km-down', action: 'Move Back / Down', key: 'S', code: 'KeyS' },
  { id: 'km-left', action: 'Move Left', key: 'A', code: 'KeyA' },
  { id: 'km-right', action: 'Move Right', key: 'D', code: 'KeyD' },
  { id: 'km-jump', action: 'Jump / Action', key: 'Space', code: 'Space' },
  { id: 'km-interact', action: 'Interact', key: 'E', code: 'KeyE' },
  { id: 'km-menu', action: 'Pause / Overlay', key: 'Escape', code: 'Escape' },
  { id: 'km-sprint', action: 'Sprint', key: 'Shift', code: 'ShiftLeft' },
];

export const DEFAULT_GAMES: GameEntry[] = [
  {
    id: 'game-godot-demo',
    name: 'Godot Engine 2D/3D',
    platform: 'windows',
    genre: 'Sandbox / Engine',
    installed: false,
    favorite: false,
    compatibility: 'not-tested',
    compatibilityNote: 'Portable ZIP build; 3D Vulkan editor performance is untested on entry-level 3 GB RAM ARM64 phones.',
    iconGlyph: 'cpu',
    accent: 'from-sky-600 to-indigo-700',
    profile: {
      resolution: '1280x720',
      displayMode: 'windowed',
      virtualDesktop: true,
      graphicsPreset: 'low',
      textureQuality: 'low',
      shadowQuality: 'low',
      fpsLimit: 30,
      vsync: true,
      powerMode: 'balanced',
      volumePercent: 80,
      ramLimitMb: 1536,
      controlProfile: 'keyboard-mouse',
    },
  },
  {
    id: 'game-roblox-studio',
    name: 'Roblox Studio',
    platform: 'windows',
    genre: 'Creation',
    installed: false,
    favorite: false,
    compatibility: 'not-compatible',
    compatibilityNote: 'Anti-tamper and WebView2 requirements prevent running under Wine on Android. Use Remote PC / Cloud PC.',
    iconGlyph: 'star',
    accent: 'from-zinc-600 to-slate-800',
    profile: {
      resolution: '1280x720',
      displayMode: 'windowed',
      virtualDesktop: true,
      graphicsPreset: 'low',
      textureQuality: 'low',
      shadowQuality: 'off',
      fpsLimit: 30,
      vsync: true,
      powerMode: 'battery-saver',
      volumePercent: 80,
      ramLimitMb: 2048,
      controlProfile: 'keyboard-mouse',
    },
  },
  {
    id: 'game-android-notes',
    name: 'Android Native Games Hub',
    platform: 'android',
    genre: 'System Bridge',
    installed: true,
    favorite: true,
    androidPackage: 'com.android.vending',
    compatibility: 'compatible',
    compatibilityNote: 'Launches native Android games via PackageManager when wrapped as an Android APK.',
    iconGlyph: 'gamepad',
    accent: 'from-emerald-500 to-teal-700',
    profile: {
      resolution: '1280x720',
      displayMode: 'fullscreen',
      virtualDesktop: false,
      graphicsPreset: 'medium',
      textureQuality: 'medium',
      shadowQuality: 'low',
      fpsLimit: 60,
      vsync: true,
      powerMode: 'balanced',
      volumePercent: 85,
      ramLimitMb: 1536,
      controlProfile: 'touchscreen',
    },
  },
];

export function createProjectFromTemplate(
  name: string,
  template: DevTemplateKey
): DevProject {
  const now = Date.now();
  const id = `proj-${now}-${Math.random().toString(36).slice(2, 6)}`;
  const mkFile = (path: string, content: string): DevFile => ({
    id: `file-${Math.random().toString(36).slice(2, 8)}`,
    path,
    language: detectDevLanguage(path),
    content,
    updatedAt: now,
  });

  let files: DevFile[];
  switch (template) {
    case 'web':
      files = [
        mkFile(
          'index.html',
          `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>${name}</title>
    <link rel="stylesheet" href="style.css" />
  </head>
  <body>
    <main class="card">
      <h1>${name}</h1>
      <p>Built inside NEXORA Dev Center.</p>
      <button id="btn">Click counter: 0</button>
    </main>
    <script src="app.js"></script>
  </body>
</html>
`
        ),
        mkFile(
          'style.css',
          `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  font-family: system-ui, sans-serif;
  background: #0f172a;
  color: #f8fafc;
}

.card {
  padding: 24px 28px;
  border-radius: 16px;
  background: rgba(30, 41, 59, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.12);
  text-align: center;
}

button {
  margin-top: 12px;
  padding: 8px 16px;
  border-radius: 8px;
  border: none;
  background: #0284c7;
  color: white;
  font-weight: 600;
  cursor: pointer;
}
`
        ),
        mkFile(
          'app.js',
          `let count = 0;
const btn = document.getElementById('btn');
if (btn) {
  btn.addEventListener('click', () => {
    count += 1;
    btn.textContent = \`Click counter: \${count}\`;
    console.log('Counter updated:', count);
  });
}
`
        ),
      ];
      break;
    case 'python':
      files = [
        mkFile(
          'main.py',
          `# ${name} — Python starter
# Note: Running Python requires a native interpreter (e.g., Termux/Android bridge).

def greet(user: str) -> str:
    return f"Hello from NEXORA, {user}!"

if __name__ == "__main__":
    print(greet("Developer"))
`
        ),
        mkFile('README.md', `# ${name}\n\nPython project created in NEXORA Dev Center.\n`),
      ];
      break;
    case 'java':
      files = [
        mkFile(
          'Main.java',
          `// Note: Compiling Java requires JDK installed via native Android toolchain.
public class Main {
    public static void main(String[] args) {
        System.out.println("Hello from ${name}!");
    }
}
`
        ),
      ];
      break;
    case 'kotlin':
      files = [
        mkFile(
          'Main.kt',
          `// Note: Compiling Kotlin requires kotlinc/JDK via native Android toolchain.
fun main() {
    println("Hello from ${name}!")
}
`
        ),
      ];
      break;
    case 'cpp':
      files = [
        mkFile(
          'main.cpp',
          `// Note: Compiling C++ requires GCC/Clang via native Android toolchain.
#include <iostream>

int main() {
    std::cout << "Hello from ${name}!" << std::endl;
    return 0;
}
`
        ),
      ];
      break;
    case 'blank':
    default:
      files = [mkFile('README.md', `# ${name}\n\nStart adding files from the explorer panel.\n`)];
      break;
  }

  return {
    id,
    name: name.trim() || 'Untitled Project',
    template,
    files,
    createdAt: now,
    lastOpenedAt: now,
    locationLabel: `/NEXORA/Projects/${name.trim().replace(/\s+/g, '-') || 'untitled'}`,
  };
}
