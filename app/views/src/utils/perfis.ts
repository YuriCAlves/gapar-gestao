import type { Perfil } from "../types";

// Correção 3: o perfil é guardado como código ("Administradora" / "Voluntaria") e nunca aparece
// assim na tela. Os rótulos dizem a função, não a pessoa, e servem para qualquer pessoa.
export const ROTULOS_DE_PERFIL: Record<Perfil, string> = {
  Administradora: "Administração",
  Voluntaria: "Voluntariado",
};

export const rotuloDoPerfil = (perfil: Perfil) => ROTULOS_DE_PERFIL[perfil] ?? perfil;
