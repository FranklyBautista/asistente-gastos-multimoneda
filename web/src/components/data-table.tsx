import { ChevronRightIcon } from "@/components/icons";

/**
 * Tabla con los mismos datos de una gráfica, plegada bajo «Ver datos»: la alternativa textual
 * (y para lectores de pantalla) de cada SVG, que va oculto. La primera columna es la etiqueta
 * y las demás, cifras alineadas a la derecha.
 */
export function DataTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <details className="group text-sm">
      <summary className="flex [&::-webkit-details-marker]:hidden min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 text-[13px] font-semibold text-accent hover:text-accent-soft">
        <ChevronRightIcon className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" />
        Ver datos
      </summary>
      <div className="overflow-x-auto">
        <table className="mt-2 w-full text-left">
          <thead className="text-xs text-muted">
            <tr>
              {headers.map((h, i) => (
                <th key={h} className={`py-1 font-normal ${i > 0 ? "text-right" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map(([first, ...rest]) => (
              <tr key={first}>
                <td className="py-1 pr-3">{first}</td>
                {rest.map((value, i) => (
                  <td key={i} className="py-1 pl-3 text-right font-semibold whitespace-nowrap">
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export type LegendItem = { label: string; color: string; dashed?: boolean; value?: string };

/** Leyenda escrita de las gráficas con dos series o más: el color nunca va solo. */
export function Legend({ items }: { items: LegendItem[] }) {
  return (
    <ul aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-muted">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          {item.dashed ? (
            <span className="w-4 border-t-2 border-dashed" style={{ borderColor: item.color }} />
          ) : (
            <span className="size-2.5 rounded-[3px]" style={{ background: item.color }} />
          )}
          {item.label}
          {item.value ? <span className="font-bold text-foreground">{item.value}</span> : null}
        </li>
      ))}
    </ul>
  );
}
