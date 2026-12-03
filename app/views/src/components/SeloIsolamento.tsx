import type { IsolamentoAbertoResumo } from "../types/contratos";
import { formatarData } from "../utils/datas";
import { IconeAlerta } from "./Icones";
import { Selo } from "./Selos";

interface PropsDoSeloIsolamento {
  isolamento?: IsolamentoAbertoResumo | null;
  compacto?: boolean;
}

/** Selo vermelho exibido quando o animal está em isolamento ativo (CP-05). */
export function SeloIsolamento({ isolamento, compacto = false }: PropsDoSeloIsolamento) {
  if (!isolamento) return null;

  const partes: string[] = [];
  if (isolamento.motivo.trim()) {
    partes.push(`Motivo: ${isolamento.motivo.trim()}`);
  }
  if (isolamento.data_inicio) {
    partes.push(`Desde ${formatarData(isolamento.data_inicio)}`);
  }
  if (isolamento.data_fim_prevista) {
    partes.push(`Previsão de alta: ${formatarData(isolamento.data_fim_prevista)}`);
  }

  const titulo = partes.length > 0 ? partes.join(" · ") : "Animal em isolamento";

  return (
    <span
      title={titulo}
      className={`inline-flex max-w-full ${compacto ? "shrink-0" : ""}`}
    >
      <Selo cor="perigo" icone={<IconeAlerta tamanho={15} />}>
        Em isolamento
      </Selo>
    </span>
  );
}

export default SeloIsolamento;
