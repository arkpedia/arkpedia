import Module from 'node:module';

/**
 * Lets a test import a component that imports a CSS module (StyledSelect.module.css):
 * Next compiles those, Node would parse them as JavaScript. Each class name reads as its
 * own key, so markup stays deterministic. Import this before the component.
 */
const extensions = (Module as unknown as { _extensions: Record<string, (module: { exports: unknown }) => void> })._extensions;
extensions['.css'] = (module) => {
  module.exports = new Proxy({}, { get: (_target, key) => (key === '__esModule' ? false : String(key)) });
};

/** A component that imports its art (the edition switch's characters) gets what Next's loader
 *  gives one: an object with the file's path and size. Node would parse the image as JavaScript. */
for (const ext of ['.webp', '.png', '.jpg', '.avif', '.svg']) {
  extensions[ext] = (module) => {
    module.exports = { __esModule: true, default: { src: `/test-image${ext}`, width: 1, height: 1 } };
  };
}
