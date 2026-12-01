import type { ComponentProps } from "react";
import { Text as NativeText, TextInput as NativeTextInput } from "react-native";

import { fontFamily } from "@/theme";

/**
 * `Text` y `TextInput` de la app: Plus Jakarta Sans salvo que el estilo pida otra familia. Toda
 * la app los importa de aquí (eslint lo exige) para que ningún texto se quede con la fuente del
 * sistema. El peso sigue saliendo de `fontWeight` y los anidados heredan como siempre.
 */
const base = { fontFamily } as const;

export function Text({ style, ...props }: ComponentProps<typeof NativeText>) {
  return <NativeText {...props} style={[base, style]} />;
}

export function TextInput({ style, ...props }: ComponentProps<typeof NativeTextInput>) {
  return <NativeTextInput {...props} style={[base, style]} />;
}
