import globals from "globals";
import tseslint from "typescript-eslint";
import { baseConfig } from "./base.mjs";

/**
 * ESLint flat configuration for WGMS NestJS backend services and gateway.
 */
export const nestjsConfig = tseslint.config(...baseConfig, {
  languageOptions: {
    globals: {
      ...globals.node,
      ...globals.jest,
    },
  },
});

export default nestjsConfig;
