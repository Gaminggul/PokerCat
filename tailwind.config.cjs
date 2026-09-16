const { nextui } = require("@nextui-org/react");

/** @type {import('tailwindcss').Config} */
module.exports = {
    content: [
        "./src/**/*.{js,ts,jsx,tsx}",
        "./node_modules/@nextui-org/theme/dist/**/*.{js,ts,jsx,tsx}",
    ],
    darkMode: "class",
    theme: {
        extend: {
            fontFamily: {
                sans: ["Oxygen", "ui-sans-serif", "system-ui", "sans-serif"],
                display: ["Poppins", "Oxygen", "ui-sans-serif", "sans-serif"],
            },
            colors: {
                felt: {
                    DEFAULT: "#0f5132",
                    dark: "#0a3a24",
                    light: "#1a7a4c",
                },
                gold: {
                    DEFAULT: "#e7b93c",
                    dark: "#c99a1f",
                },
            },
            boxShadow: {
                table: "inset 0 0 80px rgba(0,0,0,0.55), 0 20px 60px rgba(0,0,0,0.45)",
                seat: "0 6px 20px rgba(0,0,0,0.35)",
            },
            keyframes: {
                "pulse-ring": {
                    "0%": { boxShadow: "0 0 0 0 rgba(231,185,60,0.55)" },
                    "70%": { boxShadow: "0 0 0 14px rgba(231,185,60,0)" },
                    "100%": { boxShadow: "0 0 0 0 rgba(231,185,60,0)" },
                },
                "chip-in": {
                    "0%": { transform: "translateY(-12px) scale(0.9)", opacity: "0" },
                    "100%": { transform: "translateY(0) scale(1)", opacity: "1" },
                },
            },
            animation: {
                "pulse-ring": "pulse-ring 1.8s cubic-bezier(0.66,0,0,1) infinite",
                "chip-in": "chip-in 0.25s ease-out",
            },
        },
    },
    plugins: [
        nextui({
            themes: {
                dark: {
                    colors: {
                        background: "#0a1f17",
                        foreground: "#e8f0ec",
                        primary: {
                            DEFAULT: "#1a7a4c",
                            foreground: "#ffffff",
                        },
                        secondary: {
                            DEFAULT: "#e7b93c",
                            foreground: "#1a1300",
                        },
                        focus: "#e7b93c",
                    },
                },
                light: {
                    colors: {
                        primary: {
                            DEFAULT: "#0f5132",
                            foreground: "#ffffff",
                        },
                        secondary: {
                            DEFAULT: "#c99a1f",
                            foreground: "#ffffff",
                        },
                        focus: "#0f5132",
                    },
                },
            },
        }),
    ],
};
