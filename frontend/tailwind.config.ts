import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "monospace"],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        canvas: "hsl(var(--canvas))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
      },
      boxShadow: {
        /* Soft, tinted elevation for cards; lifts a step on hover. */
        card: "0 1px 2px 0 hsl(var(--shadow-color) / 0.05), 0 1px 3px 0 hsl(var(--shadow-color) / 0.06)",
        "card-hover":
          "0 4px 12px -2px hsl(var(--shadow-color) / 0.10), 0 2px 4px -2px hsl(var(--shadow-color) / 0.06)",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        /* Switching features: the new page settles in from slightly below. */
        "page-in": {
          "0%": { opacity: "0", transform: "translateY(6px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        /* Welcome pop-up: a soft spring in, a quick fade out. Transform + opacity only. */
        "welcome-in": {
          "0%": { opacity: "0", transform: "translateY(12px) scale(0.92)" },
          "100%": { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        "welcome-out": {
          "0%": { opacity: "1", transform: "scale(1)" },
          "100%": { opacity: "0", transform: "scale(0.96)" },
        },
        "welcome-fade-in": { "0%": { opacity: "0" }, "100%": { opacity: "1" } },
        "welcome-fade-out": { "0%": { opacity: "1" }, "100%": { opacity: "0" } },
        "welcome-check": {
          "0%": { opacity: "0", transform: "scale(0.4) rotate(-12deg)" },
          "100%": { opacity: "1", transform: "scale(1) rotate(0)" },
        },
        "welcome-ring": {
          "0%": { opacity: "0.9", transform: "scale(0.8)" },
          "100%": { opacity: "0", transform: "scale(1.6)" },
        },
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "page-in": "page-in 280ms cubic-bezier(0.16, 1, 0.3, 1) backwards",
        "welcome-in": "welcome-in 520ms cubic-bezier(0.16, 1, 0.3, 1) both",
        "welcome-out": "welcome-out 260ms cubic-bezier(0.4, 0, 1, 1) both",
        "welcome-fade-in": "welcome-fade-in 400ms ease-out both",
        "welcome-fade-out": "welcome-fade-out 260ms ease-in both",
        "welcome-check": "welcome-check 420ms cubic-bezier(0.34, 1.56, 0.64, 1) 180ms both",
        "welcome-ring": "welcome-ring 900ms cubic-bezier(0.16, 1, 0.3, 1) 260ms both",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};

export default config;
