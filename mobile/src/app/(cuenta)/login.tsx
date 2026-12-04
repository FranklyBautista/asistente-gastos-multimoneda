import { Link, useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { AuthField, AuthShell } from "@/components/auth";
import { Text } from "@/components/text";
import { Button, styles } from "@/components/ui";
import { authErrorMessage } from "@/lib/auth-errors";
import { supabase } from "@/lib/supabase";
import { colors } from "@/theme";

export default function LoginScreen() {
  // auth/callback manda aquí con ?error=confirmacion si el enlace del correo no sirvió.
  const { error: callbackError } = useLocalSearchParams<{ error?: string }>();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signIn() {
    if (!email.trim() || !password) return setError("Escribe tu correo y tu contraseña.");
    setBusy(true);
    setError(null);
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    // Con sesión, el layout de (cuenta) redirige al panel solo.
    if (authError) setError(authErrorMessage(authError.code, "signIn"));
  }

  return (
    <AuthShell
      eyebrow="Asistente de gastos"
      title={"¡Hola de\nnuevo!"}
      subtitle="Inicia sesión para ver tus finanzas."
      footer={
        <Link href="/registro" style={[styles.muted, { textAlign: "center", padding: 12 }]}>
          ¿No tienes cuenta?{" "}
          <Text style={{ color: colors.accent, fontWeight: "700" }}>Regístrate</Text>
        </Link>
      }
    >
      {callbackError === "confirmacion" ? (
        <Text style={styles.error} accessibilityRole="alert">
          No se pudo confirmar el correo: el enlace venció o se abrió en otro dispositivo. Inicia
          sesión; si te lo pide, vuelve a registrarte para recibir un correo nuevo.
        </Text>
      ) : null}
      <AuthField
        icon="mail-outline"
        label="Correo"
        testID="login-correo"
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
        label="Contraseña"
        secure
        testID="login-contrasena"
        value={password}
        onChangeText={setPassword}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={signIn}
      />
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <Button label={busy ? "Entrando…" : "Entrar"} onPress={signIn} disabled={busy} />
    </AuthShell>
  );
}
