import globals from "globals";
import tseslint from "typescript-eslint";
import { baseConfig } from "./base.mjs";

/**
 * ESLint flat configuration for WGMS Next.js frontend BFF application.
 */
export const nextjsConfig = tseslint.config(...baseConfig, {
  languageOptions: {
    globals: {
      ...globals.browser,
      ...globals.node,
    },
  },
});

export default nextjsConfig;
