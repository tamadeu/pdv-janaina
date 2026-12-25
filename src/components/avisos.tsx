"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Bell } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { avisosPossiveis, desligarAvisos, lerHoraDoAviso, ligarAvisos } from "@/lib/avisos";
import { Campo } from "./comuns";

const HORAS = Array.from({ length: 16 }, (_, i) => i + 5);

export function AvisosNoCelular() {
  const hora = useLiveQuery(lerHoraDoAviso, []);
  const [ocupado, setOcupado] = useState(false);
  if (hora === undefined) return null;

  async function mudar(nova: number | null) {
    setOcupado(true);
    const falha = nova === null ? await desligarAvisos().then(() => null, () => "Não foi possível desligar.") : await ligarAvisos(nova);
    setOcupado(false);
    if (falha) toast.error(falha, { duration: 6000 });
    else toast.success(nova === null ? "Lembretes desligados." : `Lembretes todo dia, por volta das ${nova}h.`);
  }

  return (
    <section className="grid gap-3">
      <h2 className="text-xl font-bold">Lembrete no celular</h2>
      {!avisosPossiveis() ? (
        <p className="text-muted-foreground">Para receber notificações, adicione o app à tela inicial e abra por lá.</p>
      ) : hora === null ? (
        <>
          <p className="text-muted-foreground">Uma notificação de manhã, com as entregas, os vencimentos e os cheques de hoje e de amanhã.</p>
          <Button type="button" variant="outline" className="bg-card" disabled={ocupado} onClick={() => mudar(7)}><Bell /> Ligar lembretes neste celular</Button>
        </>
      ) : (
        <div className="grid grid-cols-2 items-end gap-3">
          <Campo rotulo="Avisar às">{(i) => (
            <NativeSelect id={i} disabled={ocupado} value={hora} onChange={(e) => mudar(Number(e.target.value))}>
              {HORAS.map((h) => <NativeSelectOption key={h} value={h}>{h}h</NativeSelectOption>)}
            </NativeSelect>
          )}</Campo>
          <Button type="button" variant="ghost" className="text-destructive" disabled={ocupado} onClick={() => mudar(null)}>Desligar</Button>
        </div>
      )}
    </section>
  );
}
