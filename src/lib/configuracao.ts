import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db-local";
import { CONFIGURACAO_PADRAO, ID_CONFIGURACAO } from "./dominio";

export const lerConfiguracao = async () => ({ ...CONFIGURACAO_PADRAO, ...(await db.configuracoes.get(ID_CONFIGURACAO)) });
/** Enquanto o banco local responde, vale o padrão. */
export const useConfiguracao = () => useLiveQuery(lerConfiguracao, []) ?? CONFIGURACAO_PADRAO;
