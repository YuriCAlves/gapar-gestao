import { describe, expect, it } from "vitest";
import type { StatusAnimal } from "../types";
import { STATUS_ATIVOS, TODOS_OS_STATUS } from "../utils/status";
import {
  destinosPermitidosKanban,
  podeArrastarNoKanban,
  podeSoltarNaColuna,
} from "./QuadroKanbanAnimais";

describe("QuadroKanbanAnimais (CP-05 — regras de arrastar e soltar)", () => {
  it('nunca inclui "adotado" nem "óbito" em destinosPermitidosKanban para nenhum status', () => {
    for (const status of TODOS_OS_STATUS) {
      const destinos = destinosPermitidosKanban(status);
      expect(destinos).not.toContain("adotado");
      expect(destinos).not.toContain("óbito");
      expect(destinos).not.toContain(status);
    }
  });

  it("bloqueia arraste para cartões adotados, em óbito ou marcados como congelados", () => {
    expect(
      podeArrastarNoKanban({ status_operacional: "adotado", congelado: false }),
    ).toBe(false);
    expect(
      podeArrastarNoKanban({ status_operacional: "adotado", congelado: true }),
    ).toBe(false);
    expect(
      podeArrastarNoKanban({ status_operacional: "óbito", congelado: false }),
    ).toBe(false);
    expect(
      podeArrastarNoKanban({ status_operacional: "óbito", congelado: true }),
    ).toBe(false);

    // Mesmo com status ativo, flag congelado impede arrastar
    for (const status of STATUS_ATIVOS) {
      expect(
        podeArrastarNoKanban({ status_operacional: status, congelado: true }),
      ).toBe(false);
      expect(
        podeArrastarNoKanban({ status_operacional: status, congelado: false }),
      ).toBe(true);
    }
  });

  it("podeSoltarNaColuna bloqueia mesma coluna, bloqueia adotado/óbito e permite transições entre os 4 status ativos", () => {
    // Bloqueia soltar na mesma coluna
    for (const status of TODOS_OS_STATUS) {
      expect(podeSoltarNaColuna(status, status)).toBe(false);
    }

    // Bloqueia soltar em adotado ou óbito a partir de qualquer status
    const destinosBloqueados: StatusAnimal[] = ["adotado", "óbito"];
    for (const origem of TODOS_OS_STATUS) {
      for (const destino of destinosBloqueados) {
        expect(podeSoltarNaColuna(origem, destino)).toBe(false);
      }
    }

    // Bloqueia sair de adotado ou óbito para qualquer coluna
    for (const origem of destinosBloqueados) {
      for (const destino of TODOS_OS_STATUS) {
        expect(podeSoltarNaColuna(origem, destino)).toBe(false);
      }
    }

    // Permite todas as transições válidas entre os 4 status ativos distintos
    for (const origem of STATUS_ATIVOS) {
      for (const destino of STATUS_ATIVOS) {
        expect(podeSoltarNaColuna(origem, destino)).toBe(origem !== destino);
      }
    }
  });
});
