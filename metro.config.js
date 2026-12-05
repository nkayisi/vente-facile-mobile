const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");

const config = getDefaultConfig(__dirname);

// Les migrations Drizzle sont importees comme des modules.
config.resolver.sourceExts.push("sql");

// ⚠ `inlineRem: 16` N'EST PAS UN REGLAGE DE CONFORT. NativeWind convertit ses
// classes en `rem` sur une base de 14 si on ne lui dit rien
// (`nativewind/dist/metro/index.js`) : `h-11` sortait a 38,5 points au lieu de
// 44, `h-14` a 49 au lieu de 56, `px-4` a 14. Tout l'espacement de
// l'application etait a 87,5 % de ce que le code et ses constantes annoncent.
// La valeur est figee a la compilation des styles : apres l'avoir changee,
// relancer Metro avec `--clear`.
module.exports = withNativeWind(config, { input: "./src/global.css", inlineRem: 16 });
