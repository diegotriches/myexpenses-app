"use client";

import { useEffect, useState } from "react";

/** Devolve o valor só depois que ele para de mudar por `atrasoMs` (para não buscar a cada tecla) */
export function useValorAtrasado<T>(valor: T, atrasoMs: number): T {
  const [atrasado, setAtrasado] = useState(valor);
  useEffect(() => {
    const id = setTimeout(() => setAtrasado(valor), atrasoMs);
    return () => clearTimeout(id);
  }, [valor, atrasoMs]);
  return atrasado;
}
