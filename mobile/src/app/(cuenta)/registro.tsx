import * as Linking from "expo-linking";
import { Link } from "expo-router";
import { useState } from "react";

import { AuthField, AuthShell } from "@/components/auth";
import { Text } from "@/components/text";
import { Button, styles } from "@/components/ui";
import { AUTH_CALLBACK_PATH } from "@/lib/auth-callback";
import { authErrorMessage } from "@/lib/auth-errors";
import { supabase } from "@/lib/supabase";
import { colors } from "@/theme";

export default function SignUpScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signUp() {
    if (!email.trim()) return setError("Escribe tu correo.");
    if (password.length < 8) return setError("La contraseña debe tener al menos 8 caracteres.");
    setBusy(true);
    setError(null);
    // En el APK es asistentegastos://auth/callback. En Expo Go es una URL exp:// que no está
    // en la lista de Auth, así que Supabase manda a la web (site_url) y luego se entra aquí.
    const { data, error: authError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: Linking.createURL(AUTH_CALLBACK_PATH) },
    });
    setBusy(false);
    if (authError) return setError(authErrorMessage(authError.code, "signUp"));
    if (!data.session) {
      setNotice(
        "Te enviamos un correo para confirmar la cuenta. Ábrelo desde este teléfono y entrarás directo.",
      );
    }
  }

  return (
    <AuthShell
      eyebrow="Asistente de gastos"
      title={"Crea tu\ncuenta"}
      subtitle="Bs, pesos, dólares y USDT en un solo lugar, siempre con su valor en dólares."
      footer={
        <Link href="/login" style={[styles.muted, { textAlign: "center", padding: 12 }]}>
          ¿Ya tienes cuenta?{" "}
          <Text style={{ color: colors.accent, fontWeight: "700" }}>Inicia sesión</Text>
        </Link>
      }
    >
      <AuthField
        icon="mail-outline"
        label="Correo"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="next"
      />
      <AuthField
        icon="lock-closed-outline"
        label="Contraseña (mínimo 8 caracteres)"
        secure
        value={password}
        onChangeText={setPassword}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={signUp}
      />
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      {notice ? (
        <Text style={styles.notice} accessibilityLiveRegion="polite">
          {notice}
        </Text>
      ) : null}
      <Button label={busy ? "Creando…" : "Crear cuenta"} onPress={signUp} disabled={busy} />
    </AuthShell>
  );
}
