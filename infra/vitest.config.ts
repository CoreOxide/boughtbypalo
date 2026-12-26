import { defineConfig } from "vitest/config";

// CDK synth bundles the Lambda with esbuild, which can exceed the 5s default.
export default defineConfig({ test: { testTimeout: 30_000 } });
