import { render, screen } from "@testing-library/react-native";

import { fontFamily } from "@/theme";

import { Text, TextInput } from "../text";

test("Text usa la fuente de la app y deja el peso al estilo", async () => {
  await render(<Text style={{ fontWeight: "800", fontSize: 20 }}>Saldo</Text>);
  expect(screen.getByText("Saldo")).toHaveStyle({ fontFamily, fontWeight: "800", fontSize: 20 });
});

test("una familia pedida en el estilo gana sobre la de la app", async () => {
  await render(<Text style={{ fontFamily: "monospace" }}>0x1</Text>);
  expect(screen.getByText("0x1")).toHaveStyle({ fontFamily: "monospace" });
});

test("TextInput también usa la fuente de la app", async () => {
  await render(<TextInput testID="monto" style={{ fontSize: 22 }} />);
  expect(screen.getByTestId("monto")).toHaveStyle({ fontFamily, fontSize: 22 });
});
