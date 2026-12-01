// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  { ignores: ["dist/*", ".expo/*", "src/lib/database.types.ts"] },
  {
    // Text y TextInput con la fuente de la app (src/components/text.tsx).
    ignores: ["src/components/text.tsx", "src/**/__tests__/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "react-native",
              importNames: ["Text", "TextInput"],
              message: "Usa Text y TextInput de @/components/text, con la fuente de la app.",
            },
          ],
        },
      ],
    },
  },
]);
