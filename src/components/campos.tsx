"use client";

import { Search } from "lucide-react";
import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Separados de comuns.tsx porque a página pública os usa e não deve carregar o banco local do app.

export function Campo({ rotulo, dica, children }: { rotulo: string; dica?: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id} className="text-base">{rotulo}</Label>
      {children(id)}
      {dica && <p className="text-sm text-muted-foreground">{dica}</p>}
    </div>
  );
}

export function Busca({ valor, onValor, dica }: { valor: string; onValor: (v: string) => void; dica: string }) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-3.5 left-3 size-5 text-muted-foreground" aria-hidden />
      <Input type="search" aria-label={dica} placeholder={dica} className="pl-10" value={valor} onChange={(e) => onValor(e.target.value)} />
    </div>
  );
}
