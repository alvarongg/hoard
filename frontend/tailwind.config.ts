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
        // Semantic tokens for light/dark mode
        surface: {
          DEFAULT: "var(--color-surface)",
          muted: "var(--color-surface-muted)",
        },
        content: {
          DEFAULT: "var(--color-content)",
          muted: "var(--color-content-muted)",
        },
        border: "var(--color-border)",
        accent: {
          DEFAULT: "var(--color-accent)",
          hover: "var(--color-accent-hover)",
        },
        danger: {
          DEFAULT: "var(--color-danger)",
          hover: "var(--color-danger-hover)",
        },
        success: "var(--color-success)",
        warning: "var(--color-warning)",
      },
    },
  },
  // heroui() ships its own Tailwind typings; the runtime API is the same plugin shape.
  plugins: [forms, heroui() as unknown as NonNullable<Config["plugins"]>[number]],
};

export default config;
