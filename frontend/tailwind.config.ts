import type { Config } from "tailwindcss";
import forms from "@tailwindcss/forms";
import { heroui } from "@heroui/react";

const config: Config = {
  content: [
    "./index.html",
    "./src/**/*.{ts,tsx}",
    "./node_modules/@heroui/theme/dist/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        // Semantic tokens for light/dark mode (values in src/index.css)
        surface: {
          DEFAULT: "var(--color-surface)",
          muted: "var(--color-surface-muted)",
          strong: "var(--color-surface-strong)",
        },
        content: {
          DEFAULT: "var(--color-content)",
          muted: "var(--color-content-muted)",
        },
        border: {
          DEFAULT: "var(--color-border)",
          strong: "var(--color-border-strong)",
        },
        accent: {
          DEFAULT: "var(--color-accent)",
          hover: "var(--color-accent-hover)",
          fg: "var(--color-accent-fg)",
          soft: "var(--color-accent-soft)",
          "soft-fg": "var(--color-accent-soft-fg)",
          "soft-border": "var(--color-accent-soft-border)",
        },
        danger: {
          DEFAULT: "var(--color-danger)",
          hover: "var(--color-danger-hover)",
          fg: "var(--color-danger-fg)",
          soft: "var(--color-danger-soft)",
          "soft-fg": "var(--color-danger-soft-fg)",
          "soft-border": "var(--color-danger-soft-border)",
        },
        success: {
          DEFAULT: "var(--color-success)",
          hover: "var(--color-success-hover)",
          fg: "var(--color-success-fg)",
          soft: "var(--color-success-soft)",
          "soft-fg": "var(--color-success-soft-fg)",
          "soft-border": "var(--color-success-soft-border)",
        },
        warning: {
          DEFAULT: "var(--color-warning)",
          fg: "var(--color-warning-fg)",
          soft: "var(--color-warning-soft)",
          "soft-fg": "var(--color-warning-soft-fg)",
          "soft-border": "var(--color-warning-soft-border)",
        },
      },
    },
  },
  // heroui() ships its own Tailwind typings; the runtime API is the same plugin shape.
  plugins: [forms, heroui() as unknown as NonNullable<Config["plugins"]>[number]],
};

export default config;
