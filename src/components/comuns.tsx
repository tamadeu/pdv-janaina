"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, CloudAlert, CloudCheck, CloudOff, RefreshCw, Search } from "lucide-react";
import { useId } from "react";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useConfiguracao } from "@/lib/configuracao";
import { contarPendentes } from "@/lib/db-local";
import { FORMAS, type Forma } from "@/lib/dominio";
import { abrirGaveta, fecharGaveta, useRota, voltar, type Rota } from "@/lib/rota";
import { useEstadoSync } from "@/lib/sync";
import { cn } from "@/lib/utils";

export function PilulaSync() {
  const estado = useEstadoSync();
  const pendentes = useLiveQuery(contarPendentes, []) ?? 0;
  const [Icone, texto] =
    estado === "sessao" ? [CloudAlert, "Entrar de novo"]
    : estado === "erro" ? [CloudAlert, "Falha no envio"]
    : estado === "enviando" && pendentes ? [RefreshCw, "Enviando"]
    : estado === "sem-conexao" ? [CloudOff, "Sem internet"]
    : pendentes ? [RefreshCw, "A enviar"]
    : [CloudCheck, "Em dia"];
  const alerta = estado === "sessao" || estado === "erro" || (estado === "sem-conexao" && pendentes > 0);
  return (
    <button
      onClick={() => abrirGaveta("sync")}
      className={cn("flex h-11 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium", alerta ? "bg-amarela text-amarela-tinta" : "text-muted-foreground")}
    >
      <Icone className="size-5" aria-hidden />
      {texto}
    </button>
  );
}

export function Cabecalho({ titulo, volta, acao, children }: { titulo: string; volta?: Rota; acao?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-20 flex min-h-14 items-center gap-1 bg-background px-4 pt-[env(safe-area-inset-top)]">
      {volta && (
        <button aria-label="Voltar" onClick={() => voltar(volta)} className="-ml-3 grid size-12 shrink-0 place-items-center rounded-md">
          <ArrowLeft className="size-6" />
        </button>
      )}
      <h1 className="min-w-0 flex-1 truncate text-2xl font-bold">{titulo}</h1>
      {children ?? <PilulaSync />}
      {acao}
    </header>
  );
}

export function Gaveta({ nome, titulo, descricao, children }: { nome: string; titulo: string; descricao?: string; children: React.ReactNode }) {
  const aberta = useRota().g === nome;
  return (
    <Drawer open={aberta} onOpenChange={(a) => !a && fecharGaveta()}>
      <DrawerContent className="mx-auto max-w-lg">
        <DrawerHeader>
          <DrawerTitle className="font-placa">{titulo}</DrawerTitle>
          <DrawerDescription className={descricao ? "text-base" : "sr-only"}>{descricao ?? titulo}</DrawerDescription>
        </DrawerHeader>
        <div className="rodape-seguro overflow-y-auto px-4">{aberta && children}</div>
      </DrawerContent>
    </Drawer>
  );
}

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

const semCifrao = (c: number) => (c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 });
/** Digita como na maquininha: os números entram pela direita. Tocar no campo seleciona tudo, para digitar por cima. */
export function CampoDinheiro({ valor, onValor, className, ...resto }: { valor: number; onValor: (c: number) => void } & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">R$</span>
      <Input
        {...resto}
        inputMode="numeric"
        className={cn("pl-10 text-right font-semibold", className)}
        value={semCifrao(valor)}
        onFocus={(e) => {
          const campo = e.target;
          requestAnimationFrame(() => campo.select());
        }}
        onChange={(e) => onValor(Number(e.target.value.replace(/\D/g, "").slice(0, 9)))}
      />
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

export function EscolherForma({ valor, onValor }: { valor: Forma; onValor: (f: Forma) => void }) {
  const { formas } = useConfiguracao();
  return (
    <ToggleGroup type="single" spacing={2} variant="outline" value={valor} onValueChange={(v) => v && onValor(v as Forma)} className="w-full flex-wrap" aria-label="Forma de pagamento">
      {formas.map((f) => (
        <ToggleGroupItem key={f} value={f} className={ESTILO_FORMA}>{FORMAS[f]}</ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
export const ESTILO_FORMA =
  "h-12 rounded-md border-input bg-card px-3.5 text-base data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground";

export function Vazio({ titulo, texto, children }: { titulo: string; texto: string; children?: React.ReactNode }) {
  return (
    <div className="grid justify-items-start gap-2 rounded-lg bg-card p-5">
      <h2 className="text-xl font-bold">{titulo}</h2>
      <p className="text-muted-foreground">{texto}</p>
      {children && <div className="mt-2">{children}</div>}
    </div>
  );
}

export const Lista = ({ children }: { children: React.ReactNode }) => (
  <ul className="divide-y overflow-hidden rounded-lg bg-card">{children}</ul>
);
