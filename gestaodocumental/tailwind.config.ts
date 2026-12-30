import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-roboto)", "Roboto", "Arial", "sans-serif"],
      },
      colors: {
        // Paleta "tipo Google" (Material), construída à volta do azul
        // #1a73e8 usado no Workspace/Google Cloud Console.
        brand: {
          50: "#e8f0fe",
          100: "#d2e3fc",
          200: "#aecbfa",
          300: "#8ab4f8",
          400: "#669df6",
          500: "#4285f4",
          600: "#1a73e8",
          700: "#1967d2",
          800: "#185abc",
          900: "#0b3d91",
        },
        google: {
          red: "#ea4335",
          yellow: "#fbbc04",
          green: "#34a853",
          blue: "#4285f4",
        },
        surface: {
          DEFAULT: "#ffffff",
          sunken: "#f8f9fa",
          border: "#e8eaed",
        },
      },
      borderRadius: {
        xl: "0.875rem",
      },
      boxShadow: {
        card: "0 1px 2px 0 rgba(60,64,67,0.08), 0 1px 3px 1px rgba(60,64,67,0.08)",
        "card-hover": "0 1px 3px 0 rgba(60,64,67,0.12), 0 4px 8px 3px rgba(60,64,67,0.1)",
      },
    },
  },
  plugins: [],
};

export default config;
