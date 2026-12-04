import { AuthHero } from "@/components/auth-hero";
import { AuthForm } from "@/components/forms";

export const metadata = { title: "Crear cuenta · Asistente de gastos" };

export default function SignUpPage() {
  return (
    <section className="flex flex-1 flex-col gap-7">
      <AuthHero
        title={
          <>
            Crea tu <br />
            cuenta
          </>
        }
        subtitle="Bs, pesos, dólares y USDT en un solo lugar. Después la vinculas con Telegram usando /vincular."
      />
      <AuthForm mode="registro" />
    </section>
  );
}
